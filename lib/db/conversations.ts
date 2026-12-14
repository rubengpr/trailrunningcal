import { ValidationError } from '@/lib/errors';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { maxQuestionHistory } from '@/lib/weather/utils';
import type {
  Conversation, ConversationMessage, ConversationMessageStatus, SendWeatherMessageInput,
} from '@/types/conversation.types';
import type { WeatherAnswer } from '@/types/weather.types';

interface ConversationRow {
  id: string;
  title: string | null;
  created_at: string;
  updated_at: string;
}

type MessageRow = Omit<ConversationMessage, 'createdAt' | 'toolCalls'> & {
  created_at: string;
  tool_calls: ConversationMessage['toolCalls'];
};

type StartResult =
  | { outcome: 'started' | 'replay'; message_status: ConversationMessageStatus }
  | { outcome: 'busy' | 'conflict'; message_status: null };

const conversationColumns = 'id, title, created_at, updated_at';
const messagePageSize = 100;
const pendingTimeoutMs = 90_000;

function toConversation(row: ConversationRow): Conversation {
  return { id: row.id, title: row.title, createdAt: row.created_at, updatedAt: row.updated_at };
}

function fail(operation: string, error: { code?: string } | null): never {
  if (error?.code === 'P0002') throw new ValidationError('Conversation not found', 404);
  console.error('Conversation database operation failed', { operation, code: error?.code });
  throw new Error('Conversation storage unavailable');
}

export async function listConversations(userId: string): Promise<Conversation[]> {
  const supabase = await createClient();
  const conversations: Conversation[] = [];
  for (let offset = 0; ; offset += messagePageSize) {
    const { data, error } = await supabase.from('conversations').select(conversationColumns)
      .eq('user_id', userId).order('updated_at', { ascending: false }).order('id')
      .range(offset, offset + messagePageSize - 1);
    if (error) fail('list', error);
    conversations.push(...data.map(toConversation));
    if (data.length < messagePageSize) return conversations;
  }
}

export async function getConversationMessages(conversationId: string): Promise<ConversationMessage[]> {
  const supabase = await createClient();
  const messages: ConversationMessage[] = [];
  const staleBefore = Date.now() - pendingTimeoutMs;
  for (let offset = 0; ; offset += messagePageSize) {
    const { data, error } = await supabase.from('conversation_messages')
      .select('id, role, content, created_at, status, tool_calls')
      .eq('conversation_id', conversationId).order('created_at', { ascending: true })
      .range(offset, offset + messagePageSize - 1);
    if (error) fail('read messages', error);
    messages.push(...(data as MessageRow[]).map(row => ({
      id: row.id,
      role: row.role,
      content: row.content,
      createdAt: row.created_at,
      status: row.status === 'pending' && Date.parse(row.created_at) <= staleBefore ? 'failed' : row.status,
      toolCalls: row.tool_calls,
    })));
    if (data.length < messagePageSize) return messages;
  }
}

export async function createConversation(userId: string): Promise<Conversation> {
  const { data, error } = await createAdminClient().from('conversations')
    .insert({ user_id: userId }).select(conversationColumns).single();
  if (error || !data) fail('create', error);
  return toConversation(data);
}

export async function startMessage(userId: string, input: SendWeatherMessageInput): Promise<StartResult> {
  const { data, error } = await createAdminClient().rpc('start_conversation_message', {
    p_user_id: userId,
    p_conversation_id: input.conversationId,
    p_message_id: input.messageId,
    p_question: input.question,
  }).single();
  if (error || !data) fail('start message', error);
  return data as StartResult;
}

export async function getRecentQuestions(conversationId: string, messageId: string): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from('conversation_messages').select('content')
    .eq('conversation_id', conversationId).eq('role', 'user').neq('id', messageId)
    .order('created_at', { ascending: false }).limit(maxQuestionHistory);
  if (error) fail('read context', error);
  return data.map(row => row.content).reverse();
}

export async function finishMessage(
  userId: string,
  { conversationId, messageId }: SendWeatherMessageInput,
  answer?: WeatherAnswer,
): Promise<ConversationMessageStatus> {
  const { data, error } = await createAdminClient().rpc('finish_conversation_message', {
    p_user_id: userId,
    p_conversation_id: conversationId,
    p_message_id: messageId,
    p_answer: answer?.answer ?? null,
    p_tool_calls: answer?.toolCalls ?? [],
  });
  if (error || (data !== 'completed' && data !== 'failed')) fail('finish message', error);
  return data;
}
