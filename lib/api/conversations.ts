import type { Conversation } from '@/types/conversation.types';

export async function createConversation(): Promise<Conversation> {
  const response = await fetch('/api/conversations', { method: 'POST' });
  if (!response.ok) throw new Error('Conversation could not be created');
  const body: { success: true; data: Conversation } = await response.json();
  return body.data;
}
