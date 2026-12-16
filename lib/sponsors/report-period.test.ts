import { describe, expect, it } from 'vitest';
import { getReportDays } from '@/lib/sponsors/report-data';
import { selectReportDays } from './report-period';

describe('sponsor reporting periods', () => {
  it('uses the previous calendar month across a year boundary', () => {
    const days = [{ date: '2026-11-30' }, { date: '2026-12-31' }, { date: '2027-01-07' }];
    expect(selectReportDays(days, 'lastMonth')).toEqual([days[1]]);
  });

  it.each(['banner', 'sticky'] as const)('uses the same sample month for the %s report', (campaign) => {
    const rows = getReportDays(campaign, 'lastMonth');
    expect(rows).toHaveLength(31);
    expect(rows[0].date).toBe('2026-08-01');
    expect(rows.at(-1)?.date).toBe('2026-08-31');
  });
});
