import {
  ChangeDetectionStrategy, Component, signal, computed, inject, OnInit, OnDestroy,
  afterRenderEffect, viewChild, ElementRef, NgZone, PLATFORM_ID,
} from '@angular/core';
import { CommonModule, DOCUMENT, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { EMPTY, Subscription, catchError, exhaustMap, fromEvent, merge, startWith, switchMap, timeout, timer } from 'rxjs';
import {
  Chart, CategoryScale, LinearScale, LogarithmicScale, Tooltip,
  LineController, LineElement, PointElement, Filler,
} from 'chart.js';
import { AdminService } from '../../services/admin.service';
import { AdminFinanceService } from '../../services/admin-finance.service';
import { AdminAnalyticsService, LiveAnalytics } from '../../services/admin-analytics.service';
import type { DashboardOverview, TransactionHistory } from '../../models/admin.interface';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';

Chart.register(CategoryScale, LinearScale, LogarithmicScale, Tooltip, LineController, LineElement, PointElement, Filler);

type ChartTab = 'revenue' | 'commission' | 'producer';

@Component({
  selector: 'app-admin-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe, LoadingSkeletonComponent],
  templateUrl: './admin-dashboard.component.html',
  styleUrl: './admin-dashboard.component.scss',
})
export class AdminDashboardComponent implements OnInit, OnDestroy {
  private readonly translate = inject(TranslateService);
  private readonly adminService = inject(AdminService);
  private readonly financeService = inject(AdminFinanceService);
  private readonly platformId   = inject(PLATFORM_ID);
  private readonly doc = inject(DOCUMENT);
  private readonly zone = inject(NgZone);
  private readonly analytics = inject(AdminAnalyticsService);

  readonly chartCanvas = viewChild<ElementRef<HTMLCanvasElement>>('trendChart');

  overview  = signal<DashboardOverview | null>(null);
  readonly finance = computed(() => this.overview()?.finance_kpis);
  readonly trend = computed(() => this.finance()?.trend ?? []);
  txHistory = signal<TransactionHistory | null>(null);

  loadingOverview = signal(true);
  readonly loadingTrend = this.loadingOverview;
  loadingTx       = signal(true);
  readonly live = signal<LiveAnalytics | null>(null);
  readonly liveState = signal<'loading' | 'live' | 'stale' | 'unavailable' | 'disconnected'>('loading');

  readonly watchingTime = computed(() => {
    const total = this.overview()?.total_watch_seconds;
    if (total == null) return null;
    return { hours: Math.floor(total / 3600), minutes: Math.floor(total / 60) % 60, seconds: total % 60 };
  });

  activeTab = signal<ChartTab>('revenue');

  readonly logScale = signal(false);
  readonly metricKey = computed(() => ({ revenue: 'total_revenue', commission: 'platform_commission', producer: 'producer_share' } as const)[this.activeTab()]);
  readonly metricLabel = computed(() => ({ revenue: 'tabRevenue', commission: 'tabCommission', producer: 'earnings' } as const)[this.activeTab()]);
  readonly orderedTrend = computed(() => [...this.trend()].sort((a, b) => a.period_start.localeCompare(b.period_start)));
  readonly chartValues = computed(() => this.orderedTrend().map(row => Number(row[this.metricKey()])));
  readonly canUseLog = computed(() => this.chartValues().length > 0 && this.chartValues().every(value => value > 0));
  readonly chartSummary = computed(() => {
    const rows = this.orderedTrend();
    if (!rows.length) return null;
    const key = this.metricKey();
    const peak = rows.reduce((best, row) => row[key] > best[key] ? row : best);
    const currentMonth = this.finance()?.currentMonth;
    const current = rows.find(row => row.period_start === currentMonth);
    const [baseline, latest] = this.completedTrend().slice(-2);
    const change = latest && baseline && baseline[key] > 0
      ? Math.round((latest[key] - baseline[key]) / baseline[key] * 1000) / 10 : null;
    return { peakMonth: this.shortMonth(peak.period_start), peakValue: peak[key],
      currentValue: current?.[key] ?? null, change,
      baselineMonth: this.shortMonth(baseline?.period_start ?? '') };
  });

  exactCurrency(value: number): string {
    return 'RWF ' + new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format(value);
  }

  readonly today = new Date().toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Kigali',
  });

  totalRevenue = computed(() => this.finance()?.filmTotals.total_revenue);
  totalComm = computed(() => this.finance()?.filmTotals.platform_commission);
  producerEarnings = computed(() => this.finance()?.filmTotals.producer_share);
  revenueToday = computed(() => this.finance()?.filmToday);
  revenueMonth = computed(() => this.finance()?.filmMonth);
  pendingCount = signal<number | null>(null);
  loadingPayouts = signal(true);
  recentPayments = computed(() => (this.txHistory()?.payments ?? []).slice(0, 5));

  private readonly completedTrend = computed(() => {
    const month = this.finance()?.currentMonth;
    return month ? this.orderedTrend().filter(row => row.period_start < month) : [];
  });

  /** Compare the latest two complete Kigali calendar months. */
  private trendChange = (key: 'total_revenue' | 'platform_commission' | 'producer_share') =>
    computed(() => {
      const data = this.completedTrend();
      if (data.length < 2) return null;
      const prev = data[data.length - 2][key];
      const last = data[data.length - 1][key];
      if (prev <= 0) return null;
      return Math.round(((last - prev) / prev) * 100);
    });

  revenueTrend   = this.trendChange('total_revenue');
  commTrend      = this.trendChange('platform_commission');
  producerTrend  = this.trendChange('producer_share');

  private chart: Chart | null = null;
  private subs: Subscription[] = [];

  ngOnInit(): void {
    this.subs.push(this.translate.onLangChange.subscribe(() => this.buildChart()));
    this.loadOverview();
    this.pollLive();
    this.loadTransactions();
    this.subs.push(this.financeService.pendingPayoutCount().subscribe({
      next: data => { this.pendingCount.set(data.pending_count); this.loadingPayouts.set(false); },
      error: () => this.loadingPayouts.set(false),
    }));
  }

  private loadOverview(): void {
    this.subs.push(
      this.adminService.getOverview().subscribe({
        next: (d) => { this.overview.set(d); this.loadingOverview.set(false); },
        error: ()  => { this.loadingOverview.set(false); },
      })
    );
  }

  private pollLive(): void {
    const window = this.doc.defaultView;
    if (!window || !isPlatformBrowser(this.platformId)) return;
    this.subs.push(this.zone.runOutsideAngular(() => merge(
      fromEvent(this.doc, 'visibilitychange'),
      fromEvent(window, 'online'),
      fromEvent(window, 'offline'),
    ).pipe(
      startWith(null),
      switchMap(() => {
        if (this.doc.visibilityState === 'hidden') return EMPTY;
        if (!window.navigator.onLine) {
          this.liveState.set('disconnected');
          return EMPTY;
        }
        if (this.live() && Date.now() - Date.parse(this.live()!.updatedAt) > 30_000) {
          this.liveState.set('stale');
        }
        return timer(0, 15_000).pipe(exhaustMap(() => this.analytics.live().pipe(
          timeout(12_000),
          catchError(() => {
            this.liveState.set(this.live() ? 'stale' : 'unavailable');
            return EMPTY;
          }),
        )));
      }),
    ).subscribe(data => {
      this.live.set(data);
      this.liveState.set('live');
    })));
  }

  private loadTransactions(): void {
    this.subs.push(
      this.adminService.getTransactions().subscribe({
        next: (d) => { this.txHistory.set(d); this.loadingTx.set(false); },
        error: ()  => { this.loadingTx.set(false); },
      })
    );
  }

  constructor() {
    // The conditional canvas must exist and have its final layout before Chart.js measures it.
    afterRenderEffect(() => {
      const canvas = this.chartCanvas();
      const loading = this.loadingTrend();
      this.trend();
      this.activeTab();
      this.logScale();

      if (!isPlatformBrowser(this.platformId)) return;
      if (!canvas || loading) {
        this.chart?.destroy();
        this.chart = null;
        return;
      }
      this.buildChart();
    });
  }

  setTab(tab: ChartTab): void {
    this.activeTab.set(tab);
  }

  private buildChart(): void {
    this.chart?.destroy();
    this.chart = null;
    const canvas = this.chartCanvas()?.nativeElement;
    if (!canvas) return;

    const data   = this.orderedTrend();
    const tab    = this.activeTab();
    const labels = data.map(d => this.shortMonth(d.period_start));

    const colorMap: Record<ChartTab, string> = {
      revenue:    '#c3a250',
      commission: '#818cf8',
      producer:   '#34d399',
    };
    const color = colorMap[tab];
    this.chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: this.translate.instant('admin.dashboard.chart.' + this.metricLabel()),
          data: this.chartValues(),
          borderColor: color,
          backgroundColor: color + '18',
          fill: true,
          tension: 0.15,
          cubicInterpolationMode: 'monotone',
          pointRadius: 4,
          pointHoverRadius: 7,
          pointBackgroundColor: color,
          pointBorderColor: '#0f0f0f',
          pointBorderWidth: 2,
          borderWidth: 2.5,
        }],
      },
      options: {
        responsive: true,
        // Keep resize updates synchronous: Chart.js does not cancel a delayed update on destroy.
        resizeDelay: 0,
        animation: false,
        layout: { padding: { top: 12, right: 12 } },
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#1c1c1c',
            borderColor: '#333',
            borderWidth: 1,
            titleColor: '#b3b3b3',
            bodyColor: '#e5e5e5',
            padding: 10,
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: ${this.exactCurrency(ctx.parsed.y ?? 0)}`,
            },
          },
        },
        scales: {
          x: {
            ticks: { color: '#b3b3b3', font: { size: 11 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 7 },
            grid: { display: false },
            border: { display: false },
          },
          y: {
            type: this.logScale() && this.canUseLog() ? 'logarithmic' : 'linear',
            beginAtZero: !(this.logScale() && this.canUseLog()),
            grace: '8%',
            title: { display: true, text: 'RWF', color: '#b3b3b3' },
            ticks: {
              color: '#b3b3b3',
              font: { size: 11 },
              maxTicksLimit: 6,
              callback: (value) => new Intl.NumberFormat('en-RW', { notation: 'compact', maximumFractionDigits: 1 }).format(Number(value)),
            },
            grid: { color: 'rgba(255,255,255,0.09)' },
            border: { display: false },
          },
        },
      },
    });
  }

  fmt(n: number | null | undefined): string {
    if (n == null) return '—';
    if (Math.abs(n) >= 1_000_000) return 'RWF ' + (n / 1_000_000).toFixed(1) + 'M';
    if (Math.abs(n) >= 1_000)     return 'RWF ' + (n / 1_000).toFixed(1) + 'K';
    return 'RWF ' + n.toLocaleString();
  }

  fmtNum(n: number | null | undefined): string {
    if (n == null) return '—';
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
    if (n >= 1_000)     return (n / 1_000).toFixed(1) + 'K';
    return n.toLocaleString();
  }

  fmtDate(s: string): string {
    return new Date(s).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  }

  private shortMonth(s: string): string {
    if (!s) return '';
    return new Date(s).toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'Africa/Kigali' });
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    this.chart?.destroy();
  }
}
