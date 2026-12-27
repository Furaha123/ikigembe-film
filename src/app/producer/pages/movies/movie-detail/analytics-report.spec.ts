import { MovieAnalytics } from '../../../services/producer.service';
import { bucketDate, csvCell, formatMetric, kigaliToday, presetDates, reportCsv, validDates, valueFor } from './analytics-report';

describe('producer report values', () => {
  it('includes today on all calendar presets and crosses Kigali midnight', () => {
    expect(kigaliToday(new Date('2026-01-01T22:00:00Z'))).toBe('2026-01-02');
    expect(presetDates('7d', '2026-01-02')).toEqual({ preset: '7d', start: '2025-12-27', end: '2026-01-02' });
    expect(presetDates('28d', '2026-01-02')).toEqual({ preset: '28d', start: '2025-12-06', end: '2026-01-02' });
    expect(presetDates('90d', '2026-01-02')).toEqual({ preset: '90d', start: '2025-10-05', end: '2026-01-02' });
    expect(presetDates('365d', '2026-01-02')).toEqual({ preset: '365d', start: '2025-01-03', end: '2026-01-02' });
    expect(presetDates('lifetime', '2026-01-02')).toEqual({ preset: 'lifetime', end: '2026-01-02' });
  });

  it('accepts a single date and rejects missing, impossible, inverted and future dates', () => {
    expect(validDates('2024-02-29', '2024-02-29', '2026-01-02')).toBeTrue();
    for (const [start, end] of [
      ['', '2026-01-01'], ['2025-02-29', '2026-01-01'], ['2026-01-02', '2026-01-01'],
      ['2026-01-01', '2026-01-03'], ['2026-01-01', ''], ['0000-01-01', '2026-01-01'],
    ]) expect(validDates(start, end, '2026-01-02')).toBeFalse();
  });

  const totals = { views: 12, purchases: 2, gross_revenue: 100, net_earnings: 73, watch_time_hours: 37 / 3600 };
  const point = { ...totals, period_start: '2025-12-31T22:00:00Z', bucket_date: '2026-01-01', watch_time_seconds: 37 };

  it('preserves seconds, Kigali labels and exact low revenue', () => {
    expect(valueFor(point, 'purchases')).toBe(2);
    expect(valueFor(totals, 'watchTime')).toBeCloseTo(37, 8);
    expect(valueFor({ ...point, watch_time_seconds: null }, 'watchTime')).toBeNull();
    expect(valueFor({ ...point, watch_time_seconds: 0 }, 'watchTime')).toBe(0);
    expect(formatMetric(37, 'watchTime', 'en')).toBe('37 sec');
    expect(formatMetric(37, 'watchTime', 'rw')).toBe('37 seg');
    expect(formatMetric(73, 'revenue', 'en')).toMatch(/RWF\s*73/);
    expect(bucketDate(point)).toBe('2026-01-01');
    expect(bucketDate({ ...point, bucket_date: undefined })).toBe('2026-01-01');
  });

  it('escapes fields, defuses formulas and exports dates, raw seconds and exact RWF', () => {
    expect(csvCell(' =1,"a"\nline')).toBe('"\' =1,""a""\nline"');
    expect(csvCell(-73)).toBe('"-73"');
    expect(csvCell(null)).toBe('""');
    const report: MovieAnalytics = {
      movie_id: 1, period: 'daily', trend: [point], totals: point, views: 12,
      total_buyers: 2, gross_revenue: 100, producer_earnings: 73,
      watch_stats: { total_watchers: 0, completed_count: 0, completion_rate: 0, avg_progress_percent: 0 },
    };
    const csv = reportCsv('@Title', report, { preset: 'custom', start: '2026-01-01', end: '2026-01-02' });
    expect(csv).toContain('"watch_time_seconds","estimated_producer_revenue_RWF"');
    expect(csv).toContain('"\'@Title","custom","2026-01-01","2026-01-02","Africa/Kigali"');
    expect(csv).toContain('"2026-01-01","2","37","73"');
  });
});
