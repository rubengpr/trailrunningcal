import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ start: vi.fn(), history: vi.fn(), finish: vi.fn(), ask: vi.fn() }));
vi.mock('@/lib/db/conversations', () => ({
  startMessage: mocks.start, getRecentQuestions: mocks.history, finishMessage: mocks.finish,
}));
vi.mock('@/lib/services/weather-assistant', () => ({ askWeather: mocks.ask }));

import { ValidationError } from '@/lib/errors';
import { sendWeatherMessage } from './weather-conversations';
import type { SendWeatherMessageInput } from '@/types/conversation.types';

const input: SendWeatherMessageInput = {
  conversationId: 'chat-1', messageId: 'message-2', question: '¿Y mañana?', locale: 'es',
};
const owner = 'admin-1';
const history = ['¿Qué tiempo hace hoy en Madrid?'];
const answer = { answer: 'Mañana en Madrid…', usedWeather: true, toolCalls: [{ name: 'get_forecast' }] };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.start.mockResolvedValue({ outcome: 'started', message_status: 'pending' });
  mocks.history.mockResolvedValue(history);
  mocks.ask.mockResolvedValue(answer);
  mocks.finish.mockResolvedValue('completed');
});

describe('persistent weather conversations', () => {
  it('reserves the question, reads its own chat context and saves the tool output', async () => {
    const { signal } = new AbortController();
    await expect(sendWeatherMessage(owner, input, signal)).resolves.toEqual({ messageId: input.messageId, status: 'completed' });
    expect(mocks.start).toHaveBeenCalledWith(owner, input);
    expect(mocks.start.mock.invocationCallOrder[0]).toBeLessThan(mocks.ask.mock.invocationCallOrder[0]);
    expect(mocks.history).toHaveBeenCalledWith(input.conversationId, input.messageId);
    expect(mocks.ask).toHaveBeenCalledWith({ question: input.question, locale: input.locale, history }, signal);
    expect(mocks.finish).toHaveBeenCalledWith(owner, input, answer);
  });

  it.each(['pending', 'completed', 'failed'])('replays a %s message without another model call', async status => {
    mocks.start.mockResolvedValue({ outcome: 'replay', message_status: status });
    await expect(sendWeatherMessage(owner, input)).resolves.toEqual({ messageId: input.messageId, status });
    expect(mocks.history).not.toHaveBeenCalled();
    expect(mocks.ask).not.toHaveBeenCalled();
  });

  it.each(['busy', 'conflict'])('rejects %s before the model call', async outcome => {
    mocks.start.mockResolvedValue({ outcome });
    await expect(sendWeatherMessage(owner, input)).rejects.toMatchObject({ status: 409 });
    expect(mocks.ask).not.toHaveBeenCalled();
  });

  it('fails without reading context if the owner cannot reserve a message', async () => {
    mocks.start.mockRejectedValue(new ValidationError('Conversation not found', 404));
    await expect(sendWeatherMessage(owner, input)).rejects.toMatchObject({ status: 404 });
    expect(mocks.history).not.toHaveBeenCalled();
    expect(mocks.ask).not.toHaveBeenCalled();
  });

  it('marks a question failed if the provider fails', async () => {
    mocks.ask.mockRejectedValue(new ValidationError('Weather assistant unavailable', 502));
    mocks.finish.mockResolvedValue('failed');
    await expect(sendWeatherMessage(owner, input)).rejects.toMatchObject({ status: 502 });
    expect(mocks.finish).toHaveBeenCalledWith(owner, input);
  });

  it('returns the database state when the answer arrived after expiry', async () => {
    mocks.finish.mockResolvedValue('failed');
    await expect(sendWeatherMessage(owner, input)).resolves.toEqual({ messageId: input.messageId, status: 'failed' });
  });
});
