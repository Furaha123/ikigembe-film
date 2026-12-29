import { REPORT_CHART_FONT } from '../report-chart-font';
import { AdminServerPagerComponent } from '../../../shared/components/admin-server-pager.component';
import { ReportTablePageDirective } from '../report-table-page.directive';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, DestroyRef, ElementRef, PLATFORM_ID, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { CategoryScale, Chart, Legend, LineController, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js';
import { validCalendarRange } from '../../../../shared/utils/local-date';
import { Subject, catchError, of, startWith, switchMap } from 'rxjs';
import { AdminAnalyticsService, TrafficAnalytics, TrafficQuery, TrafficRange } from '../../../services/admin-analytics.service';

Chart.register(CategoryScale, LinearScale, LineController, LineElement, PointElement, Legend, Tooltip);

@Component({
  selector: 'app-traffic-analytics',
  imports: [AdminServerPagerComponent, ReportTablePageDirective, CommonModule, ReactiveFormsModule, TranslatePipe],
  templateUrl: './traffic-analytics.component.html',
  styleUrl: './traffic-analytics.component.scss',
})
export class TrafficAnalyticsComponent {
  private readonly api = inject(AdminAnalyticsService);
  private readonly destroy = inject(DestroyRef);
  private readonly platform = inject(PLATFORM_ID);
  private readonly translate = inject(TranslateService);
  private readonly requests = new Subject<TrafficQuery>();
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('trafficChart');
  private chart?: Chart;

  readonly ranges: readonly TrafficRange[] = ['today', 'yesterday', 'last7', 'last30', 'custom'];
  readonly range = signal<TrafficRange>('last30');
  readonly lastQuery = signal<TrafficQuery>({ range: 'last30' });
  readonly dateForm = inject(FormBuilder).nonNullable.group({
    start: ['', Validators.required], end: ['', Validators.required],
  });
  readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  readonly report = signal<TrafficAnalytics | null>(null);
  readonly hourly = signal(false);
  readonly points = computed(() => this.hourly() ? this.report()?.hourly : this.report()?.daily);

  constructor() {
    this.requests.pipe(
      startWith(this.lastQuery()),
      switchMap(query => {
        this.state.set('loading');
        this.report.set(null);
        return this.api.traffic(query).pipe(catchError(() => of(null)));
      }),
      takeUntilDestroyed(this.destroy),
    ).subscribe(report => {
      this.report.set(report);
      this.hourly.set(false);
      this.state.set(report ? 'ready' : 'error');
    });

    afterRenderEffect(() => {
      const canvas = this.canvas();
      const points = this.points();
      const hourly = this.hourly();
      this.chart?.destroy();
      this.chart = undefined;
      if (!isPlatformBrowser(this.platform) || !canvas || !points?.length) return;

      const formatter = new Intl.DateTimeFormat(this.translate.getCurrentLang() || 'en', {
        timeZone: 'Africa/Kigali',
        ...(hourly ? { hour: '2-digit', hourCycle: 'h23' } : { month: 'short', day: 'numeric' }),
      });
      this.chart = new Chart(canvas.nativeElement, {
        type: 'line',
        data: {
          labels: points.map(item => formatter.format(new Date(item.bucket))),
          datasets: [
            { label: this.translate.instant('admin.traffic.visitors'), data: points.map(item => item.visitors), borderColor: '#c3a250', backgroundColor: '#c3a250' },
            { label: this.translate.instant('admin.traffic.pageViews'), data: points.map(item => item.views), borderColor: '#e5e5e5', backgroundColor: '#e5e5e5', borderDash: [5, 4] },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          scales: { y: { beginAtZero: true, ticks: { font: REPORT_CHART_FONT, precision: 0, color: '#b3b3b3' }, grid: { color: '#333' } },
                    x: { ticks: { font: REPORT_CHART_FONT, color: '#b3b3b3', maxTicksLimit: 10 }, grid: { display: false } } },
          plugins: {
            legend: { labels: { color: '#e5e5e5', font: REPORT_CHART_FONT } },
            tooltip: { titleFont: REPORT_CHART_FONT, bodyFont: REPORT_CHART_FONT },
          },
        },
      });
    });
    this.destroy.onDestroy(() => this.chart?.destroy());
  }

  selectRange(range: TrafficRange): void {
    this.range.set(range);
    if (range !== 'custom') this.load({ range });
  }

  validCustom(): boolean {
    const { start, end } = this.dateForm.getRawValue();
    return validCalendarRange(start, end) && Date.parse(end) - Date.parse(start) < 90 * 86_400_000;
  }

  submitCustom(): void {
    const { start, end } = this.dateForm.getRawValue();
    if (!this.validCustom()) return;
    this.load({ range: 'custom', start, end });
  }

  load(query: TrafficQuery): void {
    this.lastQuery.set(query);
    this.requests.next(query);
  }
}
