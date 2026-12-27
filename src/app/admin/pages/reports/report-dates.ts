import { inclusiveCalendarStart, kigaliDateString, validCalendarRange } from '../../../shared/utils/local-date';

export const REPORT_PRESETS = ['7D', '14D', '28D', '1M', '3M', '6M', '1Y'] as const;
export type ReportPreset = typeof REPORT_PRESETS[number];
export interface ReportDates { start: string; end: string }

export function resolveReportDates(preset: ReportPreset, end = kigaliDateString()): ReportDates {
  const count = Number.parseInt(preset, 10);
  if (preset.endsWith('D')) return { start: inclusiveCalendarStart(end, count), end };

  // Calendar lookback keeps the same day, clamped to the target month's last day.
  // UTC operations here act on date-only values, independent of the browser zone.
  const day = new Date(end);
  const originalDay = day.getUTCDate();
  const months = preset === '1Y' ? 12 : count;
  day.setUTCDate(1);
  day.setUTCMonth(day.getUTCMonth() - months);
  const last = new Date(day);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  day.setUTCDate(Math.min(originalDay, last.getUTCDate()));
  return { start: day.toISOString().slice(0, 10), end };
}

export function validReportDates(range: ReportDates, maxInclusiveDays = Infinity): boolean {
  return validCalendarRange(range.start, range.end)
    && Date.parse(range.end) - Date.parse(range.start) < maxInclusiveDays * 86_400_000;
}
