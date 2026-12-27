import { AnalyticsPeriod, MovieAnalytics, MovieAnalyticsPoint } from '../../../services/producer.service';

export const PRESETS = ['7d', '28d', '90d', '365d', 'lifetime', 'custom'] as const;
export type Preset = typeof PRESETS[number];
export type DateSelection =
  | { preset: 'lifetime'; end: string }
  | { preset: Exclude<Preset, 'lifetime'>; start: string; end: string };

export const METRICS = ['purchases', 'watchTime', 'revenue'] as const;
export type Metric = typeof METRICS[number];
export type ChartType = 'line' | 'bar';
const DAY = 86_400_000;

export function kigaliToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Africa/Kigali', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  return ['year', 'month', 'day'].map(key => parts.find(part => part.type === key)?.value).join('-');
}

export function presetDates(preset: Exclude<Preset, 'custom'>, end = kigaliToday()): DateSelection {
  if (preset === 'lifetime') return { preset, end };
  const start = new Date(Date.parse(end) - (Number.parseInt(preset, 10) - 1) * DAY);
  return { preset, start: start.toISOString().slice(0, 10), end };
}

export function validDates(start: string, end: string, today = kigaliToday()): boolean {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000')
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  return valid(start) && valid(end) && start <= end && end <= today;
}

export function defaultGrouping(range: DateSelection): AnalyticsPeriod {
  if (range.preset === '7d') return 'daily';
  if (range.preset === '28d') return 'weekly';
  return 'monthly';
}

export function bucketDate(point: MovieAnalyticsPoint): string {
  return point.bucket_date ?? kigaliToday(new Date(point.period_start));
}

export function valueFor(point: MovieAnalytics['totals'], metric: Metric): number | null {
  if (metric === 'purchases') return point.purchases;
  if (metric === 'revenue') return point.net_earnings;
  return point.watch_time_seconds === undefined ? point.watch_time_hours * 3600 : point.watch_time_seconds;
}

export function formatMetric(value: number, metric: Metric, locale: string): string {
  if (metric === 'revenue') {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: 'RWF', currencyDisplay: 'code' }).format(value);
  }
  if (metric === 'watchTime') {
    const [unit, scale] = Math.abs(value) >= 3600 ? ['hour', 3600] as const
      : Math.abs(value) >= 60 ? ['minute', 60] as const : ['second', 1] as const;
    if (locale === 'rw') {
      const units = { hour: 'saa', minute: 'min', second: 'seg' };
      return `${new Intl.NumberFormat(locale, { maximumSignificantDigits: 6 }).format(value / scale)} ${units[unit]}`;
    }
    return new Intl.NumberFormat(locale, {
      style: 'unit', unit, unitDisplay: 'short', maximumSignificantDigits: 6,
    }).format(value / scale);
  }
  return new Intl.NumberFormat(locale).format(value);
}

export function formatReportDate(date: string, locale: string, monthly = false): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC', month: 'short', year: 'numeric', day: monthly ? undefined : 'numeric',
  }).format(new Date(date));
}

export function reportBuckets(report: MovieAnalytics, dates: DateSelection) {
  const points = new Map(report.trend.map(point => [bucketDate(point), point]));
  const first = 'start' in dates ? dates.start : [...points.keys()].sort()[0];
  if (!first || !points.size) return [];
  const day = new Date(first);
  if (report.period === 'monthly') day.setUTCDate(1);
  if (report.period === 'weekly') day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  const last = Date.parse(dates.end);
  const buckets: { date: string; point?: MovieAnalyticsPoint }[] = [];
  while (day.getTime() <= last) {
    const date = day.toISOString().slice(0, 10);
    buckets.push({ date, point: points.get(date) });
    if (report.period === 'monthly') day.setUTCMonth(day.getUTCMonth() + 1);
    else day.setUTCDate(day.getUTCDate() + (report.period === 'weekly' ? 7 : 1));
  }
  return buckets;
}

export function csvCell(value: string | number | null): string {
  let text = String(value ?? '');
  if (typeof value === 'string' && /^(?:[\s\uFEFF]*[=+@-]|[\t\r\n])/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function reportCsv(title: string, report: MovieAnalytics, dates: DateSelection): string {
  const record = (kind: string, date: string, point: MovieAnalytics['totals']) => [
    kind, title, dates.preset, 'start' in dates ? dates.start : null, dates.end, 'Africa/Kigali',
    report.period, date, point.purchases, valueFor(point, 'watchTime'), point.net_earnings,
    kind === 'total' ? report.report?.undated_watch_seconds ?? null : null,
  ];
  return [
    ['row', 'movie', 'range', 'start_date', 'end_date', 'timezone', 'grouping', 'bucket_start',
      'purchases', 'watch_time_seconds', 'estimated_producer_revenue_RWF', 'undated_watch_time_seconds'],
    record('total', '', report.totals),
    ...report.trend.map(point => record('bucket', bucketDate(point), point)),
  ].map(row => row.map(csvCell).join(',')).join('\r\n');
}
