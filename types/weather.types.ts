import type { Locale } from '@/i18n';

export interface WeatherQuestion {
  question: string;
  locale: Locale;
}

export interface WeatherAnswer {
  answer: string;
  usedWeather: boolean;
  toolCalls: WeatherToolCall[];
}

export interface CurrentWeather {
  location: string;
  time: string;
  timezone: string;
  temperatureC: number;
  apparentTemperatureC: number;
  humidityPercent: number;
  precipitationMm: number;
  windSpeedKmh: number;
  weatherCode: number;
}

export interface WeatherToolCall {
  name: 'get_weather';
  input: { location: string | null };
  result: CurrentWeather | { error: 'invalid_location_argument' | 'location_not_found' | 'weather_unavailable' };
  durationMs: number;
}
