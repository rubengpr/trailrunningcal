import { isLocalHour, parseHourlyWindow } from '@/lib/weather/utils';
import type { CurrentWeather, HourlyForecast, HourlyWindow, WeatherForecast } from '@/types/weather.types';

interface Place {
  name: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  country?: string;
}

interface LocationResponse {
  results?: Place[];
}

interface CurrentResponse {
  timezone: string;
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    precipitation: number;
    wind_speed_10m: number;
    weather_code: number;
  };
}

interface DailyResponse {
  timezone: string;
  daily: {
    time: string[];
    weather_code: (number | null)[];
    temperature_2m_min: (number | null)[];
    temperature_2m_max: (number | null)[];
    precipitation_probability_max: (number | null)[];
    precipitation_sum: (number | null)[];
    wind_speed_10m_max: (number | null)[];
  };
}

const hourlyVariables = [
  'temperature_2m',
  'precipitation_probability',
  'precipitation',
  'wind_speed_10m',
  'wind_gusts_10m',
] as const;

type HourlyVariable = typeof hourlyVariables[number];

interface HourlyResponse {
  timezone: string;
  hourly: { time: string[] } & Partial<Record<HourlyVariable, (number | null)[] | null>>;
}

const forecastDays = 7;

async function read<T>(url: URL, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  });
  if (!response.ok) throw new Error('Weather provider request failed');
  return response.json() as Promise<T>;
}

function normalizePlaceName(value: string): string {
  return value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

async function resolveLocation(location: string, signal: AbortSignal): Promise<Place | null> {
  const search = new URL('https://geocoding-api.open-meteo.com/v1/search');
  search.search = new URLSearchParams({
    name: location,
    count: '10',
    language: 'es',
    format: 'json',
  }).toString();
  const { results } = await read<LocationResponse>(search, signal);
  const name = normalizePlaceName(location.split(',')[0]);
  const place = results?.find(candidate => typeof candidate.name === 'string' && normalizePlaceName(candidate.name) === name)
    ?? results?.[0];
  if (!place) return null;
  if (!place.name || !Number.isFinite(place.latitude) || !Number.isFinite(place.longitude)) {
    throw new Error('Invalid weather location');
  }

  return place;
}

function formatLocation(place: Place): string {
  return [place.name, place.admin1, place.country].filter(Boolean).join(', ');
}

function forecastUrl(place: Place): URL {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    temperature_unit: 'celsius',
    wind_speed_unit: 'kmh',
    precipitation_unit: 'mm',
    timezone: 'auto',
  }).toString();
  return url;
}

export async function getCurrentWeather(
  location: string,
  signal: AbortSignal,
): Promise<CurrentWeather | null> {
  const place = await resolveLocation(location, signal);
  if (!place) return null;

  const url = forecastUrl(place);
  url.searchParams.set('current', 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m');
  url.searchParams.set('forecast_days', '1');
  const data = await read<CurrentResponse>(url, signal);
  const current = data.current;
  const values = [current?.temperature_2m, current?.apparent_temperature,
    current?.relative_humidity_2m, current?.precipitation,
    current?.wind_speed_10m, current?.weather_code];
  if (!current?.time || !data.timezone || !values.every(Number.isFinite)) {
    throw new Error('Invalid current weather');
  }
  return {
    location: formatLocation(place),
    time: current.time,
    timezone: data.timezone,
    temperatureC: current.temperature_2m,
    apparentTemperatureC: current.apparent_temperature,
    humidityPercent: current.relative_humidity_2m,
    precipitationMm: current.precipitation,
    windSpeedKmh: current.wind_speed_10m,
    weatherCode: current.weather_code,
  };
}

export async function getForecast(location: string, signal: AbortSignal): Promise<WeatherForecast | null> {
  const place = await resolveLocation(location, signal);
  if (!place) return null;

  const url = forecastUrl(place);
  url.searchParams.set('daily', 'weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max,precipitation_sum,wind_speed_10m_max');
  url.searchParams.set('forecast_days', String(forecastDays));
  const { timezone, daily } = await read<DailyResponse>(url, signal);
  if (!timezone || !Array.isArray(daily?.time) || daily.time.length !== forecastDays) {
    throw new Error('Invalid daily forecast');
  }

  const days = daily.time.map((date, index) => {
    const day = {
      date,
      weatherCode: daily.weather_code?.[index],
      minTemperatureC: daily.temperature_2m_min?.[index],
      maxTemperatureC: daily.temperature_2m_max?.[index],
      maxPrecipitationProbabilityPercent: daily.precipitation_probability_max?.[index],
      precipitationMm: daily.precipitation_sum?.[index],
      maxWindSpeedKmh: daily.wind_speed_10m_max?.[index],
    };
    const { date: localDate, ...values } = day;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate) || !Object.values(values).every(value => value === null || Number.isFinite(value))) {
      throw new Error('Invalid daily forecast');
    }
    return day;
  });

  return { location: formatLocation(place), timezone, days };
}

export async function getHourlyForecast(
  location: string,
  { startLocal, endLocal }: HourlyWindow,
  signal: AbortSignal,
): Promise<HourlyForecast | null> {
  if (!parseHourlyWindow(startLocal, endLocal)) throw new Error('Invalid hourly forecast window');
  const place = await resolveLocation(location, signal);
  if (!place) return null;

  const url = forecastUrl(place);
  url.searchParams.set('hourly', hourlyVariables.join(','));
  url.searchParams.set('start_hour', startLocal);
  url.searchParams.set('end_hour', endLocal);
  const { timezone, hourly } = await read<HourlyResponse>(url, signal);
  if (!timezone || !Array.isArray(hourly?.time) || hourly.time.length === 0 || !hourly.time.every((time, index) =>
    isLocalHour(time) && time >= startLocal && time <= endLocal && (index === 0 || time > hourly.time[index - 1]),
  )) {
    throw new Error('Invalid hourly forecast timestamps');
  }
  for (const variable of hourlyVariables) {
    const series = hourly[variable];
    if (series != null && (!Array.isArray(series) || series.length !== hourly.time.length
      || !series.every(value => value === null || Number.isFinite(value)))) {
      throw new Error('Invalid hourly forecast measurements');
    }
  }

  const hours = hourly.time.map((time, index) => ({
    time,
    temperatureC: hourly.temperature_2m?.[index] ?? null,
    previousHourPrecipitationProbabilityPercent: hourly.precipitation_probability?.[index] ?? null,
    previousHourPrecipitationMm: hourly.precipitation?.[index] ?? null,
    windSpeedKmh: hourly.wind_speed_10m?.[index] ?? null,
    previousHourWindGustKmh: hourly.wind_gusts_10m?.[index] ?? null,
  }));

  return { location: formatLocation(place), timezone, startLocal, endLocal, hours };
}
