import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ create: vi.fn(), weather: vi.fn(), forecast: vi.fn(), hourly: vi.fn() }));
vi.mock('@/lib/integrations/openai/client', () => ({
  createOpenAIClient: () => ({ responses: { create: mocks.create } }),
}));
vi.mock('@/lib/integrations/open-meteo/client', () => ({
  getCurrentWeather: mocks.weather, getForecast: mocks.forecast, getHourlyForecast: mocks.hourly,
}));
vi.mock('@/lib/integrations/langfuse/tracing', () => ({
  traceAiWorkflow: vi.fn((_options, execute) => execute()),
}));
vi.mock('@/lib/integrations/latitude/tracing', () => ({
  traceTool: vi.fn((_name, _id, _arguments, execute) => execute()),
}));

import { askWeather } from '@/lib/services/weather-assistant';
import { traceAiWorkflow } from '@/lib/integrations/langfuse/tracing';
import { traceTool } from '@/lib/integrations/latitude/tracing';

const call = (args = '{"location":"Berga"}', name = 'get_weather') => ({
  id: 'response-1', status: 'completed', output_text: '',
  output: [{ type: 'function_call', call_id: 'call-1', name, arguments: args }],
});
const final = { id: 'response-2', status: 'completed', output: [{ type: 'message' }], output_text: 'Hace 18 °C en Berga.' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('OPENAI_API_KEY', 'test-key');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('weather assistant loop', () => {
  it('executes the tool and links its output to the next response with instructions and tools', async () => {
    mocks.create.mockResolvedValueOnce(call()).mockResolvedValueOnce(final);
    mocks.weather.mockResolvedValue({ location: 'Berga, España', temperatureC: 18 });

    await expect(askWeather({ question: '¿Qué tiempo hace en Berga?', locale: 'es' }))
      .resolves.toMatchObject({ answer: final.output_text, usedWeather: true, toolCalls: [{ name: 'get_weather' }] });
    expect(mocks.weather).toHaveBeenCalledWith('Berga', expect.any(AbortSignal));
    const first = mocks.create.mock.calls[0][0];
    const next = mocks.create.mock.calls[1][0];
    expect(first.input).toEqual([{ role: 'user', content: '¿Qué tiempo hace en Berga?' }]);
    expect(next).toMatchObject({ previous_response_id: 'response-1', instructions: first.instructions, tools: first.tools });
    expect(next.input).toEqual([{
      type: 'function_call_output', call_id: 'call-1',
      output: JSON.stringify({ location: 'Berga, España', temperatureC: 18 }),
    }]);
    expect(traceAiWorkflow).toHaveBeenCalledWith(expect.objectContaining({
      name: 'weather-assistant', tags: ['weather-assistant'],
      metadata: { feature: 'weather-assistant', locale: 'es' },
    }), expect.any(Function));
    expect(traceTool).toHaveBeenCalledWith('get_weather', 'call-1', '{"location":"Berga"}', expect.any(Function));
  });

  it('executes the forecast tool for tomorrow and returns its dated data to the model', async () => {
    const forecast = { location: 'Madrid, España', timezone: 'Europe/Madrid', days: [{ date: '2026-12-12', maxTemperatureC: 12 }] };
    mocks.create.mockResolvedValueOnce(call('{"location":"Madrid","dates":["tomorrow"]}', 'get_forecast'))
      .mockResolvedValueOnce({ ...final, output_text: 'Mañana en Madrid se esperan 12 °C de máxima.' });
    mocks.forecast.mockResolvedValue({ ...forecast, days: [{ date: '2026-12-11', maxTemperatureC: 9 }, ...forecast.days] });

    const result = await askWeather({ question: '¿Qué tiempo hará mañana en Madrid?', locale: 'es' });

    expect(mocks.forecast).toHaveBeenCalledWith('Madrid', expect.any(AbortSignal));
    expect(mocks.weather).not.toHaveBeenCalled();
    expect(result.usedWeather).toBe(true);
    expect(result.toolCalls).toMatchObject([{ name: 'get_forecast', result: forecast }]);
    expect(mocks.create.mock.calls[1][0].input[0].output).toBe(JSON.stringify(forecast));
  });

  it.each([
    {
      name: 'keeps Madrid when asked about tomorrow',
      history: ['¿Qué tiempo hace hoy en Madrid?'],
      question: '¿Y mañana?',
      location: 'Madrid',
    },
    {
      name: 'keeps tomorrow when the location changes to Berga',
      history: ['¿Qué tiempo hace hoy en Madrid?', '¿Y mañana?'],
      question: '¿Y en Berga?',
      location: 'Berga',
    },
    {
      name: 'keeps the rain forecast for tomorrow when the user supplies Madrid',
      history: ['¿Lloverá mañana?'],
      question: 'Madrid',
      location: 'Madrid',
    },
  ])('$name', async ({ history, question, location }) => {
    const forecast = { location, timezone: 'Europe/Madrid', days: [{ date: '2026-12-12', precipitationMm: 0 }] };
    const dates = ['tomorrow'];
    mocks.forecast.mockResolvedValue({ ...forecast, days: [{ date: '2026-12-11', precipitationMm: 10 }, ...forecast.days] });
    mocks.create.mockResolvedValueOnce(call(JSON.stringify({ location, dates }), 'get_forecast'))
      .mockResolvedValueOnce({ ...final, output_text: `Mañana en ${location} no se espera lluvia.` });

    const result = await askWeather({ question, locale: 'es', history });

    const first = mocks.create.mock.calls[0][0];
    expect(first.input).toEqual([{ role: 'user', content: JSON.stringify({ question, history }) }]);
    expect(first.previous_response_id).toBeUndefined();
    expect(mocks.forecast).toHaveBeenCalledWith(location, expect.any(AbortSignal));
    expect(mocks.weather).not.toHaveBeenCalled();
    expect(result.toolCalls).toMatchObject([{ name: 'get_forecast', input: { location, dates }, result: forecast }]);
    expect(mocks.create.mock.calls[1][0].input).toEqual([{
      type: 'function_call_output', call_id: 'call-1', output: JSON.stringify(forecast),
    }]);
  });

  it('returns only the requested calendar dates, even when they are nonconsecutive', async () => {
    const days = ['2026-12-11', '2026-12-12', '2026-12-13'].map(date => ({ date }));
    const forecast = { location: 'Madrid', timezone: 'Europe/Madrid', days };
    mocks.forecast.mockResolvedValue(forecast);
    mocks.create.mockResolvedValueOnce(call('{"location":"Madrid","dates":["2026-12-13","today"]}', 'get_forecast'))
      .mockResolvedValueOnce(final);

    const result = await askWeather({ question: 'El tiempo de Madrid hoy y el domingo', locale: 'es' });

    expect(result.toolCalls[0].result).toEqual({ ...forecast, days: [days[0], days[2]] });
  });

  it('retains the available week for an open-ended forecast', async () => {
    const forecast = { location: 'Madrid', timezone: 'Europe/Madrid', days: [{ date: '2026-12-11' }, { date: '2026-12-12' }] };
    mocks.forecast.mockResolvedValue(forecast);
    mocks.create.mockResolvedValueOnce(call('{"location":"Madrid","dates":null}', 'get_forecast'))
      .mockResolvedValueOnce(final);

    const result = await askWeather({ question: 'El pronóstico semanal de Madrid', locale: 'es' });

    expect(result.toolCalls[0].result).toEqual(forecast);
  });

  it.each([[[]], [['2026-02-30']], [[123]], [Array(8).fill('tomorrow')]])('rejects invalid forecast dates: %j', async dates => {
    mocks.create.mockResolvedValueOnce(call(JSON.stringify({ location: 'Madrid', dates }), 'get_forecast'))
      .mockResolvedValueOnce(final);

    const result = await askWeather({ question: 'El pronóstico de Madrid', locale: 'es' });

    expect(result.toolCalls[0].result).toEqual({ error: 'invalid_forecast_dates' });
    expect(mocks.forecast).not.toHaveBeenCalled();
  });

  it('returns an error when the requested dates fall outside the forecast window', async () => {
    mocks.forecast.mockResolvedValue({ location: 'Madrid', timezone: 'Europe/Madrid', days: [{ date: '2026-12-11' }] });
    mocks.create.mockResolvedValueOnce(call('{"location":"Madrid","dates":["2026-12-30"]}', 'get_forecast'))
      .mockResolvedValueOnce(final);

    const result = await askWeather({ question: 'El 30 de diciembre en Madrid', locale: 'es' });

    expect(result.usedWeather).toBe(false);
    expect(result.toolCalls[0].result).toEqual({ error: 'forecast_dates_unavailable' });
  });

  it('passes the requested local hours to the hourly forecast tool and returns its output', async () => {
    const window = { startLocal: '2026-12-12T08:00', endLocal: '2026-12-12T12:00' };
    const forecast = { location: 'Madrid', timezone: 'Europe/Madrid', ...window, hours: [{ time: window.startLocal, temperatureC: 5 }] };
    mocks.hourly.mockResolvedValue(forecast);
    mocks.create.mockResolvedValueOnce(call(JSON.stringify({ location: 'Madrid', ...window }), 'get_hourly_forecast'))
      .mockResolvedValueOnce(final);

    const input = { question: '¿Y de 8 a 12?', locale: 'es' as const, history: ['¿Qué tiempo hará mañana en Madrid?'] };
    const result = await askWeather(input);

    expect(mocks.create.mock.calls[0][0].input).toEqual([{
      role: 'user', content: JSON.stringify({ question: input.question, history: input.history }),
    }]);
    expect(mocks.hourly).toHaveBeenCalledWith('Madrid', window, expect.any(AbortSignal));
    expect(mocks.forecast).not.toHaveBeenCalled();
    expect(result.toolCalls).toMatchObject([{ name: 'get_hourly_forecast', input: { location: 'Madrid', ...window }, result: forecast }]);
    expect(JSON.parse(mocks.create.mock.calls[1][0].input[0].output)).toEqual(forecast);
  });

  it.each([
    { startLocal: '2026-12-12T12:00', endLocal: '2026-12-12T08:00' },
    { startLocal: '2026-02-30T08:00', endLocal: '2026-03-02T09:00' },
    { startLocal: '2026-12-12T08:30', endLocal: '2026-12-12T12:00' },
  ])('rejects an invalid hourly window before consulting the provider', async window => {
    mocks.create.mockResolvedValueOnce(call(JSON.stringify({ location: 'Madrid', ...window }), 'get_hourly_forecast'))
      .mockResolvedValueOnce(final);

    const result = await askWeather({ question: '¿Qué tiempo hará en Madrid?', locale: 'es' });

    expect(result.usedWeather).toBe(false);
    expect(result.toolCalls[0].result).toEqual({ error: 'invalid_hourly_window' });
    expect(mocks.hourly).not.toHaveBeenCalled();
  });

  it('returns a clarification without executing weather when the model requests a location', async () => {
    mocks.create.mockResolvedValue({ ...final, output_text: '¿En qué localidad?' });
    const result = await askWeather({ question: '¿Qué tiempo hace?', locale: 'es' });
    expect(result).toEqual({ answer: '¿En qué localidad?', usedWeather: false, toolCalls: [] });
    expect(mocks.weather).not.toHaveBeenCalled();
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });

  it.each(['{', '{}', '{"location":""}', '{"location":123}', '{"location":"x"}'])('does not execute invalid tool arguments: %s', async args => {
    mocks.create.mockResolvedValueOnce(call(args)).mockResolvedValueOnce(final);
    await askWeather({ question: 'Berga', locale: 'es' });
    expect(mocks.weather).not.toHaveBeenCalled();
    expect(mocks.create.mock.calls[1][0].input[0].output).toContain('invalid_location_argument');
  });

  it('reports a missing location to the model instead of inventing data', async () => {
    mocks.create.mockResolvedValueOnce(call()).mockResolvedValueOnce(final);
    mocks.weather.mockResolvedValue(null);
    const result = await askWeather({ question: 'Berga', locale: 'es' });
    expect(result.usedWeather).toBe(false);
    expect(mocks.create.mock.calls[1][0].input[0].output).toContain('location_not_found');
  });

  it('returns a safe tool error when the weather provider fails', async () => {
    mocks.create.mockResolvedValueOnce(call()).mockResolvedValueOnce(final);
    mocks.weather.mockRejectedValue(new Error('private provider details'));
    await askWeather({ question: 'Berga', locale: 'es' });
    expect(mocks.create.mock.calls[1][0].input[0].output).toBe('{"error":"weather_unavailable"}');
  });

  it('never executes unknown tools', async () => {
    mocks.create.mockResolvedValue(call('{}', 'delete_event'));
    await expect(askWeather({ question: 'Berga', locale: 'es' })).rejects.toMatchObject({ status: 502 });
    expect(mocks.weather).not.toHaveBeenCalled();
  });

  it('bounds tool calls and forces a final response on the third model request', async () => {
    mocks.create.mockResolvedValueOnce(call()).mockResolvedValueOnce(call()).mockResolvedValueOnce(final);
    mocks.weather.mockResolvedValue(null);
    await askWeather({ question: 'Berga', locale: 'ca' });
    expect(mocks.create).toHaveBeenCalledTimes(3);
    expect(mocks.weather).toHaveBeenCalledTimes(2);
    expect(mocks.create.mock.calls[2][0].tool_choice).toBe('none');
    expect(mocks.create.mock.calls[0][0].instructions).toContain('Catalan');
  });

  it.each([
    { ...final, status: 'incomplete' },
    { ...final, output_text: '' },
  ])('rejects incomplete or empty final responses', async response => {
    mocks.create.mockResolvedValue(response);
    await expect(askWeather({ question: 'Berga', locale: 'es' })).rejects.toMatchObject({ status: 502 });
  });

  it('fails before external calls if the API key is missing', async () => {
    vi.stubEnv('OPENAI_API_KEY', '');
    await expect(askWeather({ question: 'Berga', locale: 'es' })).rejects.toMatchObject({ status: 503 });
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
