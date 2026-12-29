import { kigaliDateString, validCalendarRange } from '../../../shared/utils/local-date';
import { resolveReportDates, validReportDates } from './report-dates';

describe('Reporting dates', () => {
  it('includes exactly N Kigali dates across months and years', () => {
    expect(resolveReportDates('7D', '2026-01-03')).toEqual({ start: '2025-12-28', end: '2026-01-03' });
    expect(resolveReportDates('14D', '2026-01-03').start).toBe('2025-12-21');
    expect(resolveReportDates('28D', '2026-01-03').start).toBe('2025-12-07');
  });

  it('clamps calendar lookbacks at month and leap-year ends', () => {
    expect(resolveReportDates('1M', '2024-03-31').start).toBe('2024-02-29');
    expect(resolveReportDates('3M', '2026-05-31').start).toBe('2026-02-28');
    expect(resolveReportDates('6M', '2026-08-31').start).toBe('2026-02-28');
    expect(resolveReportDates('1Y', '2024-02-29').start).toBe('2023-02-28');
  });

  it('uses Kigali midnight and validates date-only inputs', () => {
    expect(kigaliDateString(new Date('2026-08-31T21:59:59Z'))).toBe('2026-08-31');
    expect(kigaliDateString(new Date('2026-08-31T22:00:00Z'))).toBe('2026-09-01');
    expect(validCalendarRange('2026-09-01', '2026-09-02', '2026-09-01')).toBeFalse();
    expect(validReportDates({ start: '2025-02-29', end: '2025-03-01' })).toBeFalse();
    expect(validReportDates({ start: '2025-03-01', end: '2025-02-28' })).toBeFalse();
  });
});
