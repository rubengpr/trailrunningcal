'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { ArrowUp, ChevronDown, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorMessage } from '@/components/ui/error-message';
import { sendWeatherMessage, WeatherRequestError } from '@/lib/api/weather-assistant';
import { maxQuestionLength } from '@/lib/weather/utils';
import type { Locale } from '@/i18n';
import type { ConversationMessage } from '@/types/conversation.types';

export default function WeatherForm({ conversationId, messages }: {
  conversationId: string;
  messages: ConversationMessage[];
}) {
  const t = useTranslations('admin.weather');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState<{ id: string; content: string } | null>(null);
  const [submitError, setSubmitError] = useState<{ id: string; busy: boolean } | null>(null);
  const [required, setRequired] = useState(false);
  const composer = useRef<HTMLFormElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const submission = useRef<{ id: string; content: string } | null>(null);
  const inFlight = useRef(false);
  const hasPending = messages.some(message => message.status === 'pending');
  const pending = sending !== null || hasPending;
  const showSubmitError = submitError && !messages.some(message => message.id === submitError.id);
  const alreadyVisible = messages.some(message => message.id === sending?.id);

  useEffect(() => {
    if (!hasPending) return;
    const timer = setInterval(() => router.refresh(), 2500);
    return () => clearInterval(timer);
  }, [hasPending, router]);

  useEffect(() => {
    const history = transcript.current;
    if (!history || (!messages.length && !sending)) return;

    if (getComputedStyle(history).overflowY === 'auto') {
      history.scrollTop = history.scrollHeight;
    } else {
      composer.current?.scrollIntoView({ block: 'end' });
    }
  }, [messages, sending]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || inFlight.current) return;
    const content = question.trim();
    if (!content) {
      setRequired(true);
      return;
    }

    const previous = submission.current;
    const previousFailed = messages.some(message => message.id === previous?.id && message.status === 'failed');
    const message = previous?.content === content && !previousFailed
      ? previous
      : { id: crypto.randomUUID(), content };
    submission.current = message;
    inFlight.current = true;
    setRequired(false);
    setSubmitError(null);
    setQuestion('');
    setSending(message);
    try {
      const result = await sendWeatherMessage({ conversationId, messageId: message.id, question: content, locale });
      if (result.status === 'failed') setQuestion(content);
      submission.current = null;
    } catch (error) {
      if (error instanceof WeatherRequestError) submission.current = null;
      setSubmitError({ id: message.id, busy: error instanceof WeatherRequestError && error.status === 409 });
      setQuestion(content);
    } finally {
      inFlight.current = false;
      setSending(null);
      router.refresh();
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6">
      <h1 className="shrink-0 text-2xl font-semibold tracking-tight">{t('title')}</h1>
      <div ref={transcript} className="flex min-h-0 flex-1 flex-col md:-me-4 md:overflow-y-auto md:pe-4 md:[scrollbar-width:thin]">
        <ol role="log" aria-live="polite" className="mt-auto space-y-5 text-sm/6">
          {messages.map(message => (
            <li key={message.id} className="flex flex-col gap-3">
              <p className={message.role === 'user'
                ? 'max-w-[85%] self-end whitespace-pre-wrap wrap-break-word rounded-2xl rounded-br-sm bg-gray-100 px-4 py-2 text-gray-900'
                : 'whitespace-pre-wrap wrap-break-word text-gray-800'}>
                {message.content}
              </p>
              {message.toolCalls.length ? (
                <details className="group/tool-count min-w-0 text-sm text-gray-700">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded px-1 py-1 text-gray-600 hover:text-gray-900 [&::-webkit-details-marker]:hidden">
                    <ChevronDown aria-hidden="true" className="size-4 shrink-0 -rotate-90 group-open/tool-count:rotate-0" />
                    {t('tool.count', { count: message.toolCalls.length })}
                  </summary>
                  <ul className="mt-1 divide-y divide-gray-200 pl-6">
                    {message.toolCalls.map(({ name, input, result, durationMs }, toolIndex) => (
                      <li key={toolIndex} className="py-2">
                        <details className="group/tool">
                          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 rounded px-1 hover:text-gray-900 [&::-webkit-details-marker]:hidden">
                            <ChevronDown aria-hidden="true" className="size-4 shrink-0 -rotate-90 group-open/tool:rotate-0" />
                            <code>{name}</code>
                            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-gray-600 tabular-nums">
                              {t('error' in result ? 'tool.failedDuration' : 'tool.duration', { duration: durationMs })}
                            </span>
                          </summary>
                          <dl className="mt-2 grid gap-2">
                            <dt className="font-medium">{t('tool.input')}</dt>
                            <dd><pre className="whitespace-pre-wrap wrap-break-word rounded-lg bg-gray-50 p-2 text-xs">{JSON.stringify(input, null, 2)}</pre></dd>
                            <dt className="font-medium">{t('tool.result')}</dt>
                            <dd>
                              {'error' in result ? (
                                <p>{t(`tool.errors.${result.error}`)}</p>
                              ) : (
                                <pre className="whitespace-pre-wrap wrap-break-word rounded-lg bg-gray-50 p-2 text-xs">{JSON.stringify(result, null, 2)}</pre>
                              )}
                            </dd>
                          </dl>
                        </details>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
              {message.status === 'failed' ? (
                <ErrorMessage message={t('requestFailed')} showRetry={false} variant="compact" />
              ) : null}
            </li>
          ))}
          {sending && !alreadyVisible ? (
            <li className="flex flex-col">
              <p className="max-w-[85%] self-end whitespace-pre-wrap wrap-break-word rounded-2xl rounded-br-sm bg-gray-100 px-4 py-2 text-gray-900">
                {sending.content}
              </p>
            </li>
          ) : null}
        </ol>
      </div>
      <form ref={composer} onSubmit={submit} noValidate className="sticky bottom-0 shrink-0 bg-white pb-[env(safe-area-inset-bottom)] md:static">
        {showSubmitError ? (
          <ErrorMessage message={t(submitError.busy ? 'chatBusy' : 'requestFailed')} showRetry={false} variant="compact" />
        ) : null}
        {required ? <ErrorMessage message={t('required')} showRetry={false} variant="compact" /> : null}
        <label htmlFor="weather-question" className="sr-only">{t('question')}</label>
        <div className="flex items-end gap-1 rounded-3xl border border-gray-300 bg-gray-50 p-1">
          <div className="relative min-w-0 flex-1 text-base/6 md:text-sm/6">
            {/* Mirror the wrapping, including a final empty line, to size the textarea. */}
            <div aria-hidden="true" className="invisible max-h-48 min-h-9 overflow-hidden whitespace-pre-wrap wrap-break-word px-3 py-1.5 md:min-h-8 md:py-1">
              {question}{' '}
            </div>
            <textarea
              id="weather-question"
              value={question}
              maxLength={maxQuestionLength}
              rows={1}
              placeholder={t('placeholder')}
              onChange={event => { setQuestion(event.target.value); setRequired(false); }}
              onKeyDown={event => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                event.preventDefault();
                if (!event.repeat) event.currentTarget.form?.requestSubmit();
              }}
              className="absolute inset-0 block h-full w-full resize-none overflow-y-auto wrap-break-word rounded-3xl bg-transparent px-3 py-1.5 text-base/6 outline-none placeholder:text-gray-500 md:py-1 md:text-sm/6"
            />
          </div>
          <Button
            type="submit"
            shape="pill"
            isLoading={pending}
            aria-label={t(pending ? 'sending' : 'submit')}
            className="mr-1 size-9 shrink-0 p-0! focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 md:size-8"
          >
            {pending
              ? <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />
              : <ArrowUp aria-hidden="true" className="size-5" />}
          </Button>
        </div>
      </form>
    </div>
  );
}
