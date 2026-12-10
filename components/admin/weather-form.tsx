'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowUp, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorMessage } from '@/components/ui/error-message';
import { askWeather } from '@/lib/api/weather-assistant';
import { maxQuestionLength } from '@/lib/weather/utils';
import type { Locale } from '@/i18n';
import type { WeatherAnswer } from '@/types/weather.types';

export default function WeatherForm() {
  const t = useTranslations('admin.weather');
  const locale = useLocale() as Locale;
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState<WeatherAnswer | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<'required' | 'requestFailed' | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setResult(null);
    if (!question.trim()) { setError('required'); return; }
    setError(null);
    setPending(true);
    try {
      setResult(await askWeather({ question: question.trim(), locale }));
    } catch {
      setError('requestFailed');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
      <form onSubmit={submit} noValidate className="space-y-4">
        <label htmlFor="weather-question" className="block text-sm font-medium">{t('question')}</label>
        <div className="flex items-end gap-1 rounded-[1.75rem] border border-gray-300 bg-gray-50 p-1.5 focus-within:ring-2 focus-within:ring-gray-700">
          <div className="relative min-w-0 flex-1 text-base leading-6">
            {/* Mirror the wrapping, including a final empty line, to size the textarea. */}
            <div aria-hidden="true" className="invisible max-h-48 min-h-11 overflow-hidden whitespace-pre-wrap wrap-break-word px-3 py-2.5">
              {question}{' '}
            </div>
            <textarea
              id="weather-question"
              value={question}
              maxLength={maxQuestionLength}
              rows={1}
              disabled={pending}
              placeholder={t('placeholder')}
              onChange={event => { setQuestion(event.target.value); setError(null); }}
              className="absolute inset-0 block h-full w-full resize-none overflow-y-auto wrap-break-word rounded-3xl bg-transparent px-3 py-2.5 text-base leading-6 outline-none disabled:opacity-50"
            />
          </div>
          <Button
            type="submit"
            shape="pill"
            isLoading={pending}
            aria-label={t(pending ? 'sending' : 'submit')}
            className="size-11 shrink-0 p-0! focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
          >
            {pending
              ? <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />
              : <ArrowUp aria-hidden="true" className="size-5" />}
          </Button>
        </div>
      </form>
      {error ? <ErrorMessage message={t(error)} showRetry={false} variant="compact" /> : null}
      <section aria-live="polite" aria-busy={pending} className="min-h-32 rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="mb-2 text-sm font-medium">{t('answer')}</h2>
        <p className="whitespace-pre-wrap text-sm leading-6 text-gray-700">{result?.answer ?? (pending ? t('sending') : t('empty'))}</p>
      </section>
    </div>
  );
}
