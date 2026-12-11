import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCurrentWeather, getForecast, getHourlyForecast } from '@/lib/integrations/open-meteo/client';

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


describe('hourly forecast integration', () => {
  const startLocal = '2026-12-12T08:00';
  const endLocal = '2026-12-12T09:00';
  const window = { startLocal, endLocal };
  const hourly = {
    time: [startLocal, endLocal],
    temperature_2m: [3, 5],
    precipitation_probability: [0, 40],
    precipitation: [0, 0.3],
    wind_speed_10m: [7, 9],
    wind_gusts_10m: [11, 16],
  };

  it('requests hourly variables for the supplied local time window', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ results: [place] }))
      .mockResolvedValueOnce(Response.json({ timezone: 'Europe/Madrid', hourly }));
    vi.stubGlobal('fetch', fetch);

    await getHourlyForecast('Berga', window, signal());

    const [search] = fetch.mock.calls[0];
    const [request, options] = fetch.mock.calls[1];
    expect(search.searchParams.get('name')).toBe('Berga');
    expect(request.origin + request.pathname).toBe('https://api.open-meteo.com/v1/forecast');
    expect(Object.fromEntries(request.searchParams)).toEqual({
      latitude: '42.1', longitude: '1.85', temperature_unit: 'celsius', wind_speed_unit: 'kmh',
      precipitation_unit: 'mm', timezone: 'auto', start_hour: startLocal, end_hour: endLocal,
      hourly: 'temperature_2m,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m',
    });
    expect(options.cache).toBe('no-store');
  });

  it('prefers the exact town over a more highly ranked prefix match', async () => {
    const bergamo = { name: 'Bérgamo', country: 'Italia', latitude: 45.7, longitude: 9.67 };
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ results: [bergamo, place] }))
      .mockResolvedValueOnce(Response.json({ timezone: 'Europe/Madrid', hourly }));
    vi.stubGlobal('fetch', fetch);

    const forecast = await getHourlyForecast('Berga', window, signal());

    expect(forecast?.location).toBe('Berga, Cataluña, España');
    expect(fetch.mock.calls[1][0].searchParams.get('latitude')).toBe('42.1');
  });

  it('aligns the values with their local timestamps and keeps zero measurements', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ results: [place] }))
      .mockResolvedValueOnce(Response.json({ timezone: 'Europe/Madrid', hourly })));

    await expect(getHourlyForecast('Berga', window, signal())).resolves.toEqual({
      location: 'Berga, Cataluña, España', timezone: 'Europe/Madrid', ...window,
      hours: [
        { time: startLocal, temperatureC: 3, previousHourPrecipitationProbabilityPercent: 0,
          previousHourPrecipitationMm: 0, windSpeedKmh: 7, previousHourWindGustKmh: 11 },
        { time: endLocal, temperatureC: 5, previousHourPrecipitationProbabilityPercent: 40,
          previousHourPrecipitationMm: 0.3, windSpeedKmh: 9, previousHourWindGustKmh: 16 },
      ],
    });
  });

  it('returns null for missing values and omitted series', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ results: [place] }))
      .mockResolvedValueOnce(Response.json({ timezone: 'Europe/Madrid', hourly: {
        time: hourly.time, temperature_2m: [null, 5], precipitation: [0, null], wind_speed_10m: null,
      } })));

    const forecast = await getHourlyForecast('Berga', window, signal());

    expect(forecast?.hours).toEqual([
      { time: startLocal, temperatureC: null, previousHourPrecipitationProbabilityPercent: null,
        previousHourPrecipitationMm: 0, windSpeedKmh: null, previousHourWindGustKmh: null },
      { time: endLocal, temperatureC: 5, previousHourPrecipitationProbabilityPercent: null,
        previousHourPrecipitationMm: null, windSpeedKmh: null, previousHourWindGustKmh: null },
    ]);
  });

  it('rejects a series whose values cannot be aligned with the timestamps', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ results: [place] }))
      .mockResolvedValueOnce(Response.json({ timezone: 'Europe/Madrid', hourly: { ...hourly, precipitation: [0] } })));
    await expect(getHourlyForecast('Berga', window, signal())).rejects.toThrow('Invalid hourly forecast measurements');
  });
});
