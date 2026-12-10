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
        <div className="rounded-2xl border border-gray-300 bg-gray-50 focus-within:ring-2 focus-within:ring-gray-700">
          <textarea
            id="weather-question"
            value={question}
            maxLength={maxQuestionLength}
            rows={3}
            disabled={pending}
            placeholder={t('placeholder')}
            onChange={event => { setQuestion(event.target.value); setError(null); }}
            className="block max-h-48 min-h-20 w-full resize-none overflow-y-auto rounded-t-2xl bg-transparent px-4 pt-3 pb-2 text-base outline-none field-sizing-content disabled:opacity-50"
          />
          <div className="flex justify-end px-2.5 pb-2.5">
            <Button
              type="submit"
              shape="pill"
              isLoading={pending}
              aria-label={t(pending ? 'sending' : 'submit')}
              className="size-11 p-0! focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
            >
              {pending
                ? <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />
                : <ArrowUp aria-hidden="true" className="size-5" />}
            </Button>
          </div>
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
