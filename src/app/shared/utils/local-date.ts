/**
 * YYYY-MM-DD for the date as the user sees it. `toISOString().slice(0, 10)` uses UTC, which
 * turns a local-midnight date in Kigali (UTC+2) into the previous day.
 */
export function toLocalDateString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Release times are scheduled in Kigali time (the API's TIME_ZONE, UTC+2 all year, no DST),
 * whatever the admin's browser time zone is.
 */
const KIGALI_OFFSET = '+02:00';
const KIGALI_OFFSET_MS = 2 * 3600 * 1000;

/** "2030-05-01" + "18:30" (Kigali) → ISO string with offset, for `release_at`. */
export function kigaliDateTimeToIso(date: string, time: string | null | undefined): string {
  return `${date}T${time || '00:00'}:00${KIGALI_OFFSET}`;
}

/** An ISO instant → { date: YYYY-MM-DD, time: HH:mm } in Kigali time. */
export function isoToKigaliParts(iso: string): { date: string; time: string } {
  const shifted = new Date(new Date(iso).getTime() + KIGALI_OFFSET_MS).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

/** Kigali calendar day for an instant, independent of the browser time zone. */
export function kigaliDateString(instant = new Date()): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Africa/Kigali', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(instant);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
}

/** Validate date-only bounds against the current Kigali calendar day. */
export function validCalendarRange(start: string, end: string, today = kigaliDateString()): boolean {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000')
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  return valid(start) && valid(end) && start <= end && end <= today;
}

/** Inclusive lookback over date-only calendar values. */
export function inclusiveCalendarStart(end: string, days: number): string {
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - days + 1);
  return start.toISOString().slice(0, 10);
}
