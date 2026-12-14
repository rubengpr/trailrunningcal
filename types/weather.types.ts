import type { Locale } from '@/i18n';

export interface WeatherQuestion {
  question: string;
  history?: string[];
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

export interface ForecastDay {
  date: string;
  weatherCode: number | null;
  minTemperatureC: number | null;
  maxTemperatureC: number | null;
  maxPrecipitationProbabilityPercent: number | null;
  precipitationMm: number | null;
  maxWindSpeedKmh: number | null;
}

export interface WeatherForecast {
  location: string;
  timezone: string;
  days: ForecastDay[];
}

export interface HourlyWindow {
  startLocal: string;
  endLocal: string;
}

export interface ForecastHour {
  time: string;
  temperatureC: number | null;
  previousHourPrecipitationProbabilityPercent: number | null;
  previousHourPrecipitationMm: number | null;
  windSpeedKmh: number | null;
  previousHourWindGustKmh: number | null;
}

export interface HourlyForecast extends HourlyWindow {
  location: string;
  timezone: string;
  hours: ForecastHour[];
}

export interface WeatherToolCall {
  name: 'get_weather' | 'get_forecast' | 'get_hourly_forecast';
  input: { location: string | null; dates?: string[] | null } & Partial<HourlyWindow>;
  result: CurrentWeather | WeatherForecast | HourlyForecast | { error: 'invalid_location_argument' | 'invalid_hourly_window' | 'invalid_forecast_dates' | 'forecast_dates_unavailable' | 'location_not_found' | 'weather_unavailable' };
  durationMs: number;
}
