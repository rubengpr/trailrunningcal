import { locales, type Locale } from '@/i18n';
import { assertRequestBody, parseUuidParam, ValidationError } from '@/app/api/request-validation';
import { isWeatherQuestion } from '@/lib/weather/utils';
import type { SendWeatherMessageInput } from '@/types/conversation.types';

export function parseInput(body: unknown): SendWeatherMessageInput {
  assertRequestBody(body);
  if (!isWeatherQuestion(body.question)) throw new ValidationError('Invalid question', 400);
  if (typeof body.locale !== 'string' || !locales.includes(body.locale as Locale)) {
    throw new ValidationError('Invalid locale', 400);
  }
  if (typeof body.conversationId !== 'string' || typeof body.messageId !== 'string') {
    throw new ValidationError('Invalid conversation or message ID', 400);
  }
  return {
    question: body.question.trim(),
    locale: body.locale as Locale,
    conversationId: parseUuidParam(body.conversationId, 'conversation ID'),
    messageId: parseUuidParam(body.messageId, 'message ID'),
  };
}
