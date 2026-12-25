import type { ReactNode } from 'react';
import type { Locale } from '@/i18n';

export function formatChartDate(date: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(
    new Date(`${date}T12:00:00`),
  );
}

interface SponsorChartTooltipProps {
  date: string;
  locale: Locale;
  x: number;
  align: 'start' | 'center' | 'end';
  width?: 'normal' | 'wide';
  children: ReactNode;
}

export function SponsorChartTooltip({
  date, locale, x, align, width, children,
}: SponsorChartTooltipProps) {
  const offset = align === 'end' ? '-translate-x-full' : align === 'center' ? '-translate-x-1/2' : '';
  return (
    <div
      className={`pointer-events-none absolute top-3 z-10 rounded-lg border border-stone-200 bg-white p-3 text-xs shadow-md ${width === 'wide' ? 'w-48' : 'w-44'} ${offset}`}
      style={{ left: `${x}%` }}
    >
      <p className="text-stone-500">{formatChartDate(date, locale)}</p>
      <dl className="mt-2 space-y-1 border-t border-stone-100 pt-2">{children}</dl>
    </div>
  );
}
