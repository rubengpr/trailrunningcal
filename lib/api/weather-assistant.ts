import type { SendWeatherMessageInput, WeatherMessageResult } from '@/types/conversation.types';

export class WeatherRequestError extends Error {
  constructor(public readonly status: number) {
    super('Weather request failed');
  }
}

export async function sendWeatherMessage(input: SendWeatherMessageInput): Promise<WeatherMessageResult> {
  const response = await fetch('/api/weather-assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new WeatherRequestError(response.status);
  const body: { success: true; data: WeatherMessageResult } = await response.json();
  return body.data;
}
