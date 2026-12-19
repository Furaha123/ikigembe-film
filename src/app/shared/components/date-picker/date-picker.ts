import {
  ChangeDetectionStrategy,
  Component,
  computed,
  HostListener,
  input,
  output,
  signal
} from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";

export interface DateRange {
  start: Date | null;
  end:   Date | null;
}

@Component({
  selector: "app-date-picker",
  templateUrl: "./date-picker.html",
  styleUrl: "./date-picker.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe]
})
export class DatePickerComponent {
  public disabled        = input(false);
  public singleMode      = input(false);
  public singleDate      = input<string | null>();
  public validationField = input<string>();
  public triggerLabelledBy = input<string>();
  public triggerErrorId  = input<string | null>(null);
  public dateChange      = output<DateRange>();
  public singleDateChange = output<Date>();

  protected open        = signal(false);
  protected viewYear    = signal(new Date().getFullYear());
  protected viewMonth   = signal(new Date().getMonth());   // 0-based
  protected startDate   = signal<Date | null>(null);
  protected selectedStart = computed(() => {
    const date = this.singleDate();
    return this.singleMode() && date !== undefined
      ? (date ? new Date(date + 'T00:00:00') : null)
      : this.startDate();
  });
  protected endDate     = signal<Date | null>(null);
  protected hovered     = signal<Date | null>(null);

  // Translation keys (Monday-first weekdays, 0-based months).
  protected readonly DAYS   = [0, 1, 2, 3, 4, 5, 6].map(i => `datePicker.days.${i}`);
  protected readonly MONTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(i => `datePicker.months.${i}`);

  // ── Calendar grid ──────────────────────────────────────
  protected weeks = computed(() => {
    const year  = this.viewYear();
    const month = this.viewMonth();
    const first = new Date(year, month, 1);
    // Monday-based offset (0=Mon … 6=Sun)
    const dow = first.getDay(); // 0=Sun
    const offset = dow === 0 ? 6 : dow - 1;

    const days: (Date | null)[] = [];
    for (let i = 0; i < offset; i++) days.push(null);

    const total = new Date(year, month + 1, 0).getDate();
    for (let d = 1; d <= total; d++) days.push(new Date(year, month, d));

    while (days.length % 7 !== 0) days.push(null);

    const result: (Date | null)[][] = [];
    for (let i = 0; i < days.length; i += 7) result.push(days.slice(i, i + 7));
    return result;
  });

  protected label = computed(() => {
    const s = this.selectedStart(), e = this.endDate();
    if (this.singleMode()) return s ? this.fmt(s) : 'datePicker.selectDate';
    if (s && e) return `${this.fmt(s)}  →  ${this.fmt(e)}`;
    if (s)      return `${this.fmt(s)}  →  …`;
    return 'datePicker.selectRange';
  });

  // ── Navigation ─────────────────────────────────────────
  protected toggle(): void {
    const selected = this.selectedStart();
    if (!this.open() && this.singleMode() && selected && !Number.isNaN(selected.getTime())) {
      this.viewYear.set(selected.getFullYear());
      this.viewMonth.set(selected.getMonth());
    }
    this.open.update(open => !open);
  }

  protected prevMonth() {
    let m = this.viewMonth() - 1, y = this.viewYear();
    if (m < 0) { m = 11; y--; }
    this.viewMonth.set(m); this.viewYear.set(y);
  }

  protected nextMonth() {
    let m = this.viewMonth() + 1, y = this.viewYear();
    if (m > 11) { m = 0; y++; }
    this.viewMonth.set(m); this.viewYear.set(y);
  }

  // ── Day selection ──────────────────────────────────────
  protected selectDay(day: Date | null) {
    if (!day) return;

    if (this.singleMode()) {
      this.startDate.set(day);
      this.endDate.set(null);
      this.open.set(false);
      this.singleDateChange.emit(day);
      return;
    }

    const s = this.startDate(), e = this.endDate();

    if (!s || (s && e)) {
      this.startDate.set(day);
      this.endDate.set(null);
      return;
    }

    if (day < s) {
      this.endDate.set(s);
      this.startDate.set(day);
    } else {
      this.endDate.set(day);
    }
    this.hovered.set(null);
    this.open.set(false);
    this.dateChange.emit({ start: this.startDate(), end: this.endDate() });
  }

  // ── Day state helpers ──────────────────────────────────
  protected isStart(d: Date | null)  { return d && this.sameDay(d, this.selectedStart()); }
  protected isEnd(d: Date | null)    { return d && this.sameDay(d, this.endDate()); }
  protected isToday(d: Date | null)  { return d && this.sameDay(d, new Date()); }

  protected inRange(d: Date | null): boolean {
    if (!d) return false;
    const s = this.startDate(), e = this.endDate() ?? this.hovered();
    if (!s || !e) return false;
    const lo = new Date(Math.min(s.getTime(), e.getTime()));
    const hi = new Date(Math.max(s.getTime(), e.getTime()));
    return d > lo && d < hi;
  }

  protected dayClass(d: Date | null): string {
    if (!d) return 'dp-day dp-day--empty';
    const cls: string[] = ['dp-day'];
    if (this.isToday(d))  cls.push('dp-day--today');
    if (this.isStart(d))  cls.push('dp-day--start');
    if (this.isEnd(d))    cls.push('dp-day--end');
    if (this.inRange(d))  cls.push('dp-day--range');
    return cls.join(' ');
  }

  // ── Misc ───────────────────────────────────────────────
  private sameDay(a: Date, b: Date | null): boolean {
    return !!b &&
      a.getDate()     === b.getDate() &&
      a.getMonth()    === b.getMonth() &&
      a.getFullYear() === b.getFullYear();
  }

  private fmt(d: Date): string {
    return d.toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' });
  }

  @HostListener('document:click', ['$event'])
  onDocClick(e: MouseEvent) {
    const host = (e.target as HTMLElement).closest('app-date-picker');
    if (!host) this.open.set(false);
  }
}
