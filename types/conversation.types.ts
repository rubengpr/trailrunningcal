import type { Locale } from '@/i18n';
import type { WeatherToolCall } from '@/types/weather.types';

export interface Conversation {
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ConversationMessageStatus = 'pending' | 'completed' | 'failed';

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  status: ConversationMessageStatus | null;
  toolCalls: WeatherToolCall[];
}

export interface SendWeatherMessageInput {
  conversationId: string;
  messageId: string;
  question: string;
  locale: Locale;
}

export interface WeatherMessageResult {
  messageId: string;
  status: ConversationMessageStatus;
}
