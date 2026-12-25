'use client';

import { useChartHover } from '@/hooks/use-chart-hover';
import { formatChartDate, SponsorChartTooltip } from '@/components/sponsors/sponsor-chart-tooltip';
import type { Locale } from '@/i18n';

interface DistributionChartProps {
  days: { date: string }[];
  distributions: { key: string; color: string; percentage: number }[][];
  segments: { key: string; color: string; label: string }[];
  summary: string;
  locale: Locale;
  tooltipWidth?: 'normal' | 'wide';
}

export function DistributionChart({
  days,
  distributions,
  segments,
  summary,
  locale,
  tooltipWidth = 'normal',
}: DistributionChartProps) {
  const { activeIndex, onPointerMove, onPointerLeave } = useChartHover(days.length);
  const activeDay = activeIndex === null ? null : days[activeIndex];

  return (
    <>
      <div
        aria-label={summary}
        className="relative mt-4 h-44 border-b border-l border-stone-200 px-2 pb-5 pt-2"
        role="img"
        onPointerLeave={onPointerLeave}
        onPointerMove={onPointerMove}
      >
        <div className="absolute inset-x-2 top-2 h-[calc(100%-1.75rem)]">
          <div className="pointer-events-none absolute inset-0 grid grid-rows-4">
            {[0, 1, 2, 3].map((row) => (
              <span key={row} className="border-t border-dashed border-stone-200/80" />
            ))}
          </div>
          <div className="relative flex h-full items-stretch gap-px">
            {distributions.map((distribution, index) => (
              <div
                key={days[index]?.date}
                className="flex min-w-0 flex-1 flex-col-reverse overflow-hidden rounded-[2px]"
              >
                {distribution.map(({ color, key, percentage }) => (
                  <span
                    key={key}
                    style={{ backgroundColor: color, height: `${percentage}%` }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
        <span className="absolute bottom-0 left-2 text-[10px] tabular-nums text-stone-500">
          {formatChartDate(days[0]?.date ?? '', locale)}
        </span>
        <span className="absolute bottom-0 right-0 text-[10px] tabular-nums text-stone-500">
          {formatChartDate(days.at(-1)?.date ?? '', locale)}
        </span>
        <span className="absolute left-2 top-2 text-[10px] font-medium text-stone-500">100%</span>
        {activeDay && activeIndex !== null ? (
          <SponsorChartTooltip
            date={activeDay.date}
            locale={locale}
            x={((activeIndex + 0.5) / days.length) * 100}
            align={activeIndex > days.length * 0.7 ? 'end' : 'start'}
            width={tooltipWidth}
          >
            {distributions[activeIndex].map(({ key, percentage }) => (
              <div key={key} className="flex justify-between gap-3">
                <dt>{segments.find((segment) => segment.key === key)?.label}</dt>
                <dd>{percentage.toFixed(1)}%</dd>
              </div>
            ))}
          </SponsorChartTooltip>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5 text-[11px] font-medium text-stone-500">
        {segments.map(({ color, key, label }) => (
          <span key={key} className="flex items-center gap-1.5">
            <i aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: color }} />
            {label}
          </span>
        ))}
      </div>
    </>
  );
}
