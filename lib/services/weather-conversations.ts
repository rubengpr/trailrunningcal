import { finishMessage, getRecentQuestions, startMessage } from '@/lib/db/conversations';
import { ValidationError } from '@/lib/errors';
import { askWeather } from '@/lib/services/weather-assistant';
import type { SendWeatherMessageInput, WeatherMessageResult } from '@/types/conversation.types';
import type { WeatherAnswer } from '@/types/weather.types';

export async function sendWeatherMessage(
  userId: string,
  input: SendWeatherMessageInput,
  signal?: AbortSignal,
): Promise<WeatherMessageResult> {
  const { conversationId, messageId, question, locale } = input;
  const start = await startMessage(userId, input);
  if (start.outcome === 'conflict') throw new ValidationError('Message ID conflict', 409);
  if (start.outcome === 'busy') throw new ValidationError('Conversation already has a pending message', 409);
  if (start.outcome === 'replay') return { messageId, status: start.message_status };

  let answer: WeatherAnswer;
  try {
    const history = await getRecentQuestions(conversationId, messageId);
    answer = await askWeather({ question, locale, history }, signal);
  } catch (error) {
    await finishMessage(userId, input);
    throw error;
  }

  return { messageId, status: await finishMessage(userId, input, answer) };
}
