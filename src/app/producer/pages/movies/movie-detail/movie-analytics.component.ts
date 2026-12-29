import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AnalyticsPeriod, MovieAnalytics, ProducerService } from '../../../services/producer.service';
import { AnalyticsChartComponent } from './analytics-chart.component';
import { AnalyticsDateRangeComponent } from './analytics-date-range.component';
import {
  ChartType, DateSelection, METRICS, Metric, bucketDate, defaultGrouping, formatMetric,
  formatReportDate, presetDates, reportCsv, valueFor,
} from './analytics-report';

interface ReportState { key: string; data?: MovieAnalytics; failed?: boolean }

@Component({
  selector: 'app-movie-analytics',
  imports: [NgTemplateOutlet, TranslatePipe, AnalyticsChartComponent, AnalyticsDateRangeComponent],
  templateUrl: './movie-analytics.component.html',
  styleUrl: './movie-analytics.component.scss',
})
export class MovieAnalyticsComponent {
  readonly movieId = input.required<number>();
  readonly title = input.required<string>();
  readonly lifetimeViews = input.required<number>();

  private readonly service = inject(ProducerService);
  private readonly translate = inject(TranslateService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly language = toSignal(this.translate.onLangChange);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('reportDialog');
  private readonly opener = viewChild.required<ElementRef<HTMLButtonElement>>('reportOpener');
  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('reportClose');
  private readonly cache = new Map<string, MovieAnalytics>();
  private previousOverflow: string | undefined;
  private readonly state = signal<ReportState | null>(null);
  private readonly retryCount = signal(0);
  private readonly loaded = signal(false);

  readonly locale = computed(() => this.language()?.lang ?? this.translate.getCurrentLang() ?? 'en');
  readonly metrics = METRICS;
  readonly groups: AnalyticsPeriod[] = ['daily', 'weekly', 'monthly'];
  readonly dates = signal<DateSelection>(presetDates('28d'));
  readonly completion = signal<number | null>(null);
  readonly metric = signal<Metric>('purchases');
  readonly advanced = signal(false);
  readonly group = signal<AnalyticsPeriod>('monthly');
  readonly chartType = signal<ChartType>('line');
  readonly chosenMetrics = signal<Metric[]>(['purchases', 'watchTime']);
  readonly grouping = computed(() => this.advanced() ? this.group() : defaultGrouping(this.dates()));
  private readonly key = computed(() => JSON.stringify([this.movieId(), this.bounds(), this.grouping()]));
  readonly current = computed(() => {
    const state = this.state();
    return state?.key === this.key() ? state : null;
  });
  readonly data = computed(() => this.current()?.data);
  readonly canExport = computed(() => {
    const report = this.data();
    return !!(report?.trend.length || report?.report?.undated_watch_seconds);
  });
  readonly refreshing = computed(() => this.loaded() && !this.data());
  readonly dateLabel = computed(() => {
    const dates = this.dates();
    const end = this.date(dates.end);
    return 'start' in dates ? `${this.date(dates.start)} – ${end}` : end;
  });
  readonly selectedMetrics = computed(() => this.advanced() ? this.chosenMetrics() : [this.metric()]);

  constructor() {
    effect(onCleanup => {
      const key = this.key();
      this.retryCount();
      const cached = this.cache.get(key);
      if (cached) {
        this.state.set({ key, data: cached });
        return;
      }
      const { id, bounds, grouping } = untracked(() => ({
        id: this.movieId(), bounds: this.bounds(), grouping: this.grouping(),
      }));
      this.state.set({ key });
      const request = this.service.getMovieAnalytics(id, bounds.start ? 'dates' : 'lifetime', grouping, bounds).subscribe({
        next: data => {
          if (this.cache.size >= 3) {
            const oldest = this.cache.keys().next();
            if (!oldest.done) this.cache.delete(oldest.value);
          }
          this.cache.set(key, data);
          this.completion.set(data.watch_stats.total_watchers > 0 ? data.watch_stats.completion_rate : null);
          this.loaded.set(true);
          this.state.set({ key, data });
        },
        error: () => this.state.set({ key, failed: true }),
      });
      onCleanup(() => request.unsubscribe());
    });
    inject(DestroyRef).onDestroy(() => this.restoreScroll());
  }

  private bounds(): { start?: string; end: string } {
    const dates = this.dates();
    return 'start' in dates ? { start: dates.start, end: dates.end } : { end: dates.end };
  }

  applyDates(dates: DateSelection): void {
    const current = this.bounds();
    const changed = current.start !== ('start' in dates ? dates.start : undefined) || current.end !== dates.end;
    if (!changed && dates.preset === this.dates().preset) return;
    if (changed) this.cache.clear();
    this.dates.set(dates);
  }

  retry(): void {
    this.retryCount.update(value => value + 1);
  }

  open(): void {
    this.advanced.set(true);
    this.changeDetector.detectChanges();
    const dialog = this.dialog().nativeElement;
    dialog.showModal();
    this.closeButton()?.nativeElement.focus();
    this.previousOverflow = dialog.ownerDocument.body.style.overflow;
    dialog.ownerDocument.body.style.overflow = 'hidden';
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  onClosed(): void {
    this.advanced.set(false);
    this.restoreScroll();
    this.opener().nativeElement.focus();
  }

  private restoreScroll(): void {
    if (this.previousOverflow === undefined) return;
    document.body.style.overflow = this.previousOverflow;
    this.previousOverflow = undefined;
  }

  setGroup(event: Event): void {
    this.group.set((event.target as HTMLSelectElement).value as AnalyticsPeriod);
  }

  toggleMetric(metric: Metric): void {
    this.chosenMetrics.update(metrics => metrics.includes(metric)
      ? metrics.filter(value => value !== metric) : METRICS.filter(value => value === metric || metrics.includes(value)));
  }

  display(point: MovieAnalytics['totals'], metric: Metric): string | null {
    const value = valueFor(point, metric);
    return value === null ? null : formatMetric(value, metric, this.locale());
  }

  hasMetric(report: MovieAnalytics, metric: Metric): boolean {
    return report.trend.some(point => valueFor(point, metric) !== null);
  }

  date(date: string, monthly = false): string {
    return formatReportDate(date, this.locale(), monthly);
  }

  percent(value: number): string {
    return new Intl.NumberFormat(this.locale(), { style: 'percent', maximumFractionDigits: 2 }).format(value);
  }

  readonly bucketDate = bucketDate;

  exportCsv(): void {
    const report = this.data();
    if (!report || !this.canExport()) return;
    const csv = reportCsv(this.title(), report, this.dates());
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `movie-${this.movieId()}-analytics.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
}
