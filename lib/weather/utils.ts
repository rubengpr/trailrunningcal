import type { HourlyWindow, WeatherForecast } from '@/types/weather.types';

export const maxQuestionLength = 2000;
export const maxQuestionHistory = 4;

export function isWeatherQuestion(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const length = value.trim().length;
  return length > 0 && length <= maxQuestionLength;
}

export function parseToolArguments(argumentsText: string): Record<string, unknown> | null {
  let value: unknown;
  try {
    value = JSON.parse(argumentsText);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function parseLocation(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length >= 2 && trimmed.length <= 200 ? trimmed : null;
}

const relativeDays = new Map([['today', 0], ['tomorrow', 1], ['day_after_tomorrow', 2]]);

function isForecastDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (relativeDays.has(value)) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseForecastDates(value: unknown): string[] | null | undefined {
  if (value === null) return null;
  if (Array.isArray(value) && value.length >= 1 && value.length <= 7 && value.every(isForecastDate)) {
    return value;
  }
  return undefined;
}

export function selectForecastDates(forecast: WeatherForecast, dates: string[]): WeatherForecast | null {
  const availableDates = forecast.days.map(day => day.date);
  const requestedDates = dates.map(date => {
    const offset = relativeDays.get(date);
    return offset === undefined ? date : availableDates[offset];
  });
  if (!requestedDates.every(date => availableDates.includes(date))) return null;
  return { ...forecast, days: forecast.days.filter(day => requestedDates.includes(day.date)) };
}

export function isLocalHour(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):00$/.test(value)) return false;
  const date = new Date(`${value}:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 16) === value;
}

export function parseHourlyWindow(startLocal: unknown, endLocal: unknown): HourlyWindow | null {
  if (!isLocalHour(startLocal) || !isLocalHour(endLocal) || endLocal < startLocal) return null;
  const durationMs = Date.parse(`${endLocal}:00Z`) - Date.parse(`${startLocal}:00Z`);
  if (durationMs >= 7 * 24 * 60 * 60 * 1000) return null;
  return { startLocal, endLocal };
}
