import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCurrentWeather, getForecast } from '@/lib/integrations/open-meteo/client';

afterEach(() => vi.unstubAllGlobals());
const signal = () => new AbortController().signal;
const place = { name: 'Berga', admin1: 'Cataluña', country: 'España', latitude: 42.1, longitude: 1.85 };
const current = { time: '2026-11-18T12:00', temperature_2m: 18, apparent_temperature: 17,
  relative_humidity_2m: 60, precipitation: 0, wind_speed_10m: 8, weather_code: 1 };

describe('current weather integration', () => {
  it('geocodes and returns explicit units, resolved location and local time', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ results: [place] }))
      .mockResolvedValueOnce(Response.json({ timezone: 'Europe/Madrid', current }));
    vi.stubGlobal('fetch', fetch);
    await expect(getCurrentWeather('Berga', signal())).resolves.toMatchObject({
      location: 'Berga, Cataluña, España', time: current.time, timezone: 'Europe/Madrid',
      temperatureC: 18, apparentTemperatureC: 17, windSpeedKmh: 8, precipitationMm: 0,
    });
    expect(fetch.mock.calls[0][0].searchParams.get('name')).toBe('Berga');
    expect(fetch.mock.calls[1][0].searchParams.get('latitude')).toBe('42.1');
    expect(fetch.mock.calls[1][0].searchParams.get('wind_speed_unit')).toBe('kmh');
    expect(fetch.mock.calls[1][1].cache).toBe('no-store');
  });

  it('does not query the forecast when no place is found', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal('fetch', fetch);
    await expect(getCurrentWeather('Unknown town', signal())).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('rejects missing weather values rather than presenting them as zero', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ results: [place] }))
      .mockResolvedValueOnce(Response.json({ timezone: 'Europe/Madrid', current: { ...current, temperature_2m: null } })));
    await expect(getCurrentWeather('Berga', signal())).rejects.toThrow('Invalid current weather');
  });

  it('rejects provider errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('provider details', { status: 503 })));
    await expect(getCurrentWeather('Berga', signal())).rejects.toThrow('Weather provider request failed');
  });
});


describe('daily forecast integration', () => {
  const dates = ['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];
  const daily = {
    time: dates,
    weather_code: dates.map(() => 3),
    temperature_2m_min: dates.map(() => 5),
    temperature_2m_max: dates.map(() => 12),
    precipitation_probability_max: dates.map(() => null),
    precipitation_sum: dates.map(() => 0),
    wind_speed_10m_max: dates.map(() => 15),
  };

  it('returns seven dated local forecasts and preserves missing measurements', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ results: [place] }))
      .mockResolvedValueOnce(Response.json({ timezone: 'Europe/Madrid', daily }));
    vi.stubGlobal('fetch', fetch);

    const forecast = await getForecast('Berga', signal());

    expect(forecast).toMatchObject({ location: 'Berga, Cataluña, España', timezone: 'Europe/Madrid' });
    expect(forecast?.days.map(day => day.date)).toEqual(dates);
    expect(forecast?.days[1]).toEqual({
      date: '2026-12-12', weatherCode: 3, minTemperatureC: 5, maxTemperatureC: 12,
      maxPrecipitationProbabilityPercent: null, precipitationMm: 0, maxWindSpeedKmh: 15,
    });
    const params = fetch.mock.calls[1][0].searchParams;
    expect(params.get('forecast_days')).toBe('7');
    expect(params.get('timezone')).toBe('auto');
    expect(params.get('daily')).toContain('temperature_2m_max');
    expect(params.has('current')).toBe(false);
  });

  it('rejects forecast data with incomplete daily measurements', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ results: [place] }))
      .mockResolvedValueOnce(Response.json({ timezone: 'Europe/Madrid', daily: { ...daily, temperature_2m_min: [] } }));
    vi.stubGlobal('fetch', fetch);
    await expect(getForecast('Berga', signal())).rejects.toThrow('Invalid daily forecast');
  });
});
