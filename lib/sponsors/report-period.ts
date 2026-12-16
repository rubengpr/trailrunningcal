import type { ReportingPeriod } from '@/types/sponsor-dashboard.types';

export const REPORT_START_DATE = '2026-01-01';

export function selectReportDays<T extends { date: string }>(
  days: readonly T[],
  period: ReportingPeriod,
): T[] {
  if (period === 'last30Days') return days.slice(-30);
  if (period === 'all') return days.filter(({ date }) => date >= REPORT_START_DATE);

  const lastDate = days.at(-1)?.date;
  if (!lastDate) return [];

  const latest = new Date(`${lastDate}T12:00:00Z`);
  const previousMonth = new Date(Date.UTC(latest.getUTCFullYear(), latest.getUTCMonth() - 1, 1));
  const prefix = previousMonth.toISOString().slice(0, 7);
  return days.filter(({ date }) => date.startsWith(prefix));
}
