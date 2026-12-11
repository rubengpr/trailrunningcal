import { locales, type Locale } from '@/i18n';
import { assertRequestBody, ValidationError } from '@/app/api/request-validation';
import { isWeatherQuestion, maxQuestionHistory } from '@/lib/weather/utils';
import type { WeatherQuestion } from '@/types/weather.types';

export function parseInput(body: unknown): WeatherQuestion {
  assertRequestBody(body);
  if (!isWeatherQuestion(body.question)) {
    throw new ValidationError('Invalid question', 400);
  }
  if (typeof body.locale !== 'string' || !locales.includes(body.locale as Locale)) {
    throw new ValidationError('Invalid locale', 400);
  }
  const input = { question: body.question.trim(), locale: body.locale as Locale };
  const { history } = body;
  if (history === undefined) return input;
  if (!Array.isArray(history) || history.length > maxQuestionHistory || !history.every(isWeatherQuestion)) {
    throw new ValidationError('Invalid question history', 400);
  }
  return { ...input, history: history.map(question => question.trim()) };
}
