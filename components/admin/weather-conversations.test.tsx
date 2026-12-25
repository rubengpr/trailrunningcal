// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConversationMessage } from '@/types/conversation.types';

const mocks = vi.hoisted(() => ({ create: vi.fn(), send: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock('next-intl', () => ({ useLocale: () => 'es', useTranslations: () => (key: string) => key }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }) }));
vi.mock('@/lib/api/conversations', () => ({ createConversation: mocks.create }));
vi.mock('@/lib/api/weather-assistant', () => ({
  sendWeatherMessage: mocks.send,
  WeatherRequestError: class extends Error {},
}));

import { ConversationList } from '@/components/admin/conversation-list';
import WeatherForm from '@/components/admin/weather-form';

const basePath = '/es/admin/weather';
const createdAt = '2026-12-14T08:00:00Z';
const conversation = { id: 'madrid-chat', title: 'Madrid', createdAt, updatedAt: createdAt };
const previousMessages: ConversationMessage[] = [
  { id: 'question', role: 'user', content: '¿Qué tiempo hace hoy en Madrid?', createdAt, status: 'completed', toolCalls: [] },
  {
    id: 'answer', role: 'assistant', content: 'Ahora en Madrid hay 12 °C.', createdAt, status: null,
    toolCalls: [{ name: 'get_weather', input: { location: 'Madrid' }, result: { error: 'weather_unavailable' }, durationMs: 42 }],
  },
];

beforeEach(() => {
  vi.resetAllMocks();
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('conversation history in the weather UI', () => {
  it('links to an existing chat and opens the new chat returned by the API', async () => {
    mocks.create.mockResolvedValue({ ...conversation, id: 'new-chat', title: null });
    render(<ConversationList conversations={[conversation]} basePath={basePath} selectedId={conversation.id} />);

    expect(screen.getByRole('link', { name: 'Madrid' }).getAttribute('href')).toBe(`${basePath}?chat=madrid-chat`);
    expect(screen.getByRole('link', { name: 'Madrid' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(screen.getByRole('button', { name: 'newChat' }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith(`${basePath}?chat=new-chat`));
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });

  it('renders the restored history and sends only the next question', async () => {
    mocks.send.mockResolvedValue({ status: 'completed' });
    render(<WeatherForm conversationId={conversation.id} messages={previousMessages} />);

    expect(screen.getByText('¿Qué tiempo hace hoy en Madrid?')).toBeTruthy();
    expect(screen.getByText('Ahora en Madrid hay 12 °C.')).toBeTruthy();
    expect(screen.getByText('get_weather').closest('details')?.open).toBe(false);
    fireEvent.change(screen.getByRole('textbox', { name: 'question' }), { target: { value: '¿Y mañana?' } });
    fireEvent.click(screen.getByRole('button', { name: 'submit' }));

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.send).toHaveBeenCalledExactlyOnceWith({
      conversationId: conversation.id, messageId: expect.any(String), question: '¿Y mañana?', locale: 'es',
    });
  });

  it('shows tool errors separately from failed messages', () => {
    render(<WeatherForm conversationId={conversation.id} messages={[
      ...previousMessages,
      { ...previousMessages[0], id: 'retry', status: 'failed' },
    ]} />);

    expect(screen.getAllByText('tool.count')).toHaveLength(1);
    expect(screen.getByText('tool.errors.weather_unavailable')).toBeTruthy();
    expect(screen.getAllByText('requestFailed')).toHaveLength(1);
  });

  it('blocks another send while a previously saved question is pending', () => {
    render(<WeatherForm conversationId={conversation.id} messages={[{ ...previousMessages[0], status: 'pending' }]} />);
    expect((screen.getByRole('button', { name: 'sending' }) as HTMLButtonElement).disabled).toBe(true);
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
