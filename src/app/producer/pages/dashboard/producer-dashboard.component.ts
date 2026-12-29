import {
  Component, inject, signal, computed,
  AfterViewInit, OnDestroy, OnInit, ElementRef, ViewChild,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { ActionMenuComponent, ActionMenuItem } from '../../../shared/components/action-menu/action-menu.component';
import { finalize, Subscription } from 'rxjs';
import { ProducerWalletComponent } from '../wallet/producer-wallet.component';
import {
  ProducerService, ProducerWallet, DashboardMovie, DashboardTransaction,
  AnalyticsResponse, ProducerMovie, ProducerPayouts,
} from '../../services/producer.service';
import { ContractService, ContractStatus } from '../../services/contract.service';
import { MovieApprovalContractNotificationComponent } from '../contracts/movie-approval-notification/movie-approval-contract-notification.component';
import { ContractStatusWidgetComponent } from '../contracts/status-widget/contract-status-widget.component';
import {
  Chart, LineController, LineElement, PointElement,
  LinearScale, CategoryScale, Filler, Tooltip,
} from 'chart.js';

Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Filler, Tooltip);

type Range       = '7D' | '14D' | '28D' | '1M' | '2M' | '3M' | '6M' | '1Y';
type EarningsTab = 'earnings' | 'views';
type MetricKey   = 'views' | 'watchTime' | 'earnings';

interface TrendPoint {
  label:     string;
  views:     number;
  earnings:  number;
  watchTime: number;
}

const MONTHLY_LABELS = ['Dec 25', 'Jan 26', 'Feb 26', 'Mar 26', 'Apr 26', 'May 26'];

@Component({
  selector: 'app-producer-dashboard',
  standalone: true,
  imports: [TranslatePipe, 
    CommonModule, RouterLink, ActionMenuComponent, ProducerWalletComponent,
    MovieApprovalContractNotificationComponent,
    ContractStatusWidgetComponent,
  ],
  templateUrl: './producer-dashboard.component.html',
  styleUrl: './producer-dashboard.component.scss',
})
export class ProducerDashboardComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('trendChart')       trendCanvas!:       ElementRef<HTMLCanvasElement>;
  @ViewChild('earningsChart')    earningsCanvas!:    ElementRef<HTMLCanvasElement>;
  @ViewChild('movieDetailChart') movieDetailCanvas?: ElementRef<HTMLCanvasElement>;

  private readonly producerService  = inject(ProducerService);
  private readonly router = inject(Router);
  private readonly contractService  = inject(ContractService);
  private readonly translate        = inject(TranslateService);
  readonly ranges: Range[]         = ['7D', '14D', '28D', '1M', '2M', '3M', '6M', '1Y'];

  // ── Server data signals ──────────────────────────────
  wallet            = signal<ProducerWallet | null>(null);
  payouts           = signal<ProducerPayouts | null>(null);
  analyticsResponse = signal<AnalyticsResponse | null>(null);
  dashboardMovies   = signal<DashboardMovie[]>([]);
  allTransactions   = signal<DashboardTransaction[]>([]);
  movies            = signal<ProducerMovie[]>([]);
  contractStatus    = signal<ContractStatus | null>(null);

  // ── UI state ─────────────────────────────────────────
  selectedRange  = signal<Range>('6M');
  selectedMetric = signal<MetricKey>('views');
  earningsTab    = signal<EarningsTab>('earnings');
  expandedMovie  = signal<string | null>(null);
  showAllTxns    = signal(false);
  isLoading      = signal(true);

  // ── Derived state ────────────────────────────────────
  trendData = computed<TrendPoint[]>(() => {
    const resp = this.analyticsResponse();
    if (!resp) return [];
    return resp.trend.map(p => ({
      label:     p.label,
      views:     p.views,
      earnings:  p.earnings,
      watchTime: p.watch_time_hours,
    }));
  });

  rangeStats = computed(() => {
    const resp = this.analyticsResponse();
    if (!resp) return { views: 0, earnings: 0, watchTime: 0, viewsGrowth: 0, watchGrowth: 0 };
    const t = resp.totals;
    return {
      views:       t.views,
      earnings:    t.earnings,
      watchTime:   t.watch_time_hours,
      viewsGrowth: t.views_growth_pct,
      watchGrowth: t.watch_time_growth_pct,
    };
  });

  visibleTxns = computed(() =>
    this.showAllTxns() ? this.allTransactions() : this.allTransactions().slice(0, 5)
  );

  showContractRequired = computed(() =>
    this.movies().some(m => m.approval_status === 'approved_pending_contract')
  );

  contractWarningState = computed<'expiring' | 'expired' | null>(() => {
    const s = this.contractStatus();
    if (!s) return null;
    if (!s.has_active_contract && s.contract_id) return 'expired';
    if (s.has_active_contract && s.days_remaining !== null && s.days_remaining <= 30) return 'expiring';
    return null;
  });

  private trendChart:       Chart | null = null;
  private earningsChart:    Chart | null = null;
  private movieDetailChart: Chart | null = null;
  private analyticsSub:     Subscription | null = null;

  // ── Lifecycle ─────────────────────────────────────────
  ngOnInit(): void {
    this.producerService.getDashboardMovies().subscribe({
      next: (movies) => this.dashboardMovies.set(movies),
      error: (e) => console.error('[Dashboard] movies error:', e),
    });

    this.producerService.getMovies().subscribe({
      next: (m) => this.movies.set(m),
      error: () => { /* the film list stays empty */ },
    });

    this.contractService.getStatus().subscribe({
      next: (s) => this.contractStatus.set(s),
      error: () => { /* no contract banner without a status */ },
    });
  }

  ngAfterViewInit(): void {
    // Load analytics here so the canvas elements are guaranteed to exist
    this.fetchAnalytics(this.selectedRange());
  }

  private fetchAnalytics(range: Range, rebuildMovieDetail = false): void {
    this.analyticsSub?.unsubscribe();
    this.isLoading.set(true);
    this.analyticsSub = this.producerService.getAnalytics(range).pipe(
      finalize(() => this.isLoading.set(false)),
    ).subscribe({
      next: (resp) => {
        this.analyticsResponse.set(resp);
        this.buildTrendChart();
        this.buildEarningsChart();
        if (rebuildMovieDetail) {
          const expanded = this.expandedMovie();
          if (expanded) {
            this.movieDetailChart?.destroy();
            this.movieDetailChart = null;
            setTimeout(() => this.buildMovieDetailChart(expanded), 80);
          }
        }
      },
      error: (err) => console.error('[Dashboard] analytics error:', err),
    });
  }

  // ── Range / metric controls ───────────────────────────
  setRange(r: Range): void {
    this.selectedRange.set(r);
    this.fetchAnalytics(r, true);
  }

  setMetric(m: MetricKey): void {
    this.selectedMetric.set(m);
    this.buildTrendChart();
  }

  setEarningsTab(t: EarningsTab): void {
    this.earningsTab.set(t);
    this.buildEarningsChart();
  }

  onCustomRange(start: string, end: string): void {
    if (!start || !end) return;
    this.selectedRange.set('' as Range);
    this.analyticsSub?.unsubscribe();
    this.isLoading.set(true);
    this.analyticsSub = this.producerService.getAnalytics('custom', start, end).pipe(
      finalize(() => this.isLoading.set(false)),
    ).subscribe({
      next: (resp) => {
        this.analyticsResponse.set(resp);
        this.buildTrendChart();
        this.buildEarningsChart();
      },
      error: (err) => console.error('[Dashboard] custom range error:', err),
    });
  }

  metricSummary(): string {
    const m    = this.selectedMetric();
    const data = this.trendData();
    if (!data.length) return '';
    const last = data[data.length - 1];
    const r    = this.selectedRange();
    const prefixKey = ['7D', '14D'].includes(r) ? 'dashboard.summary.on' : 'dashboard.summary.in';
    const prefix = this.translate.instant(prefixKey, { label: last.label });
    if (m === 'views')
      return `${prefix} ${this.translate.instant('dashboard.summary.views', { count: this.fmtNum(last.views) })}`;
    if (m === 'watchTime')
      return `${prefix} ${this.translate.instant('dashboard.summary.watchTime', { hours: last.watchTime.toLocaleString() })}`;
    return `${prefix} ${this.translate.instant('dashboard.summary.earnings', { amount: this.fmt(last.earnings) })}`;
  }

  // ── Movie detail panel ────────────────────────────────
  dashboardFilmActions(title: string): ActionMenuItem[] {
    return [
      { id: 'view', label: 'filmActions.view' },
      { id: 'performance', label: this.expandedMovie() === title ? 'dashboard.performance.close' : 'dashboard.performance.viewDetails' },
      { id: 'earnings', label: 'filmActions.earnings' },
    ];
  }

  runDashboardFilmAction(movie: DashboardMovie, action: { id: string; event: Event }) {
    if (action.id === 'performance') this.toggleMovieDetail(movie.title);
    else if (action.id === 'earnings') void this.router.navigate(['/producer/wallet']);
    else if (action.id === 'view') void this.router.navigate(['/producer/movies', movie.id]);
  }

  toggleMovieDetail(title: string): void {
    if (this.expandedMovie() === title) {
      this.expandedMovie.set(null);
      this.movieDetailChart?.destroy();
      this.movieDetailChart = null;
    } else {
      this.expandedMovie.set(title);
      this.movieDetailChart?.destroy();
      this.movieDetailChart = null;
      setTimeout(() => this.buildMovieDetailChart(title), 80);
    }
  }

  movieStats(title: string): DashboardMovie {
    return this.dashboardMovies().find(m => m.title === title)!;
  }

  // ── Transactions ──────────────────────────────────────
  toggleTxns(): void {
    this.showAllTxns.update(v => !v);
  }

  // ── Formatters ────────────────────────────────────────
  formatDate(isoDate: string): string {
    return new Date(isoDate).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  }

  fmtNum(n: number): string {
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
    if (n >= 1_000)     return (n / 1_000).toFixed(0) + 'K';
    return n.toLocaleString();
  }

  fmt(n: number): string {
    if (n >= 1_000_000) return 'RWF ' + (n / 1_000_000).toFixed(1) + 'M';
    if (n >= 1_000)     return 'RWF ' + (n / 1_000).toFixed(1) + 'K';
    return 'RWF ' + n.toLocaleString();
  }

  // ── Chart builders ────────────────────────────────────
  private buildMovieDetailChart(title: string): void {
    const canvas = this.movieDetailCanvas?.nativeElement;
    if (!canvas) return;

    const movie = this.dashboardMovies().find(m => m.title === title);
    if (!movie) return;

    const monthly   = movie.monthly_views;
    const range     = this.selectedRange();
    let chartLabels: string[];
    let chartData:   number[];

    if (['7D', '14D', '28D', '1M'].includes(range)) {
      const pts      = this.trendData();
      const lastTotal = monthly[monthly.length - 1] ?? 0;
      const ptsTotal  = pts.reduce((s, p) => s + p.views, 0);
      chartLabels = pts.map(p => p.label);
      chartData   = pts.map(p => ptsTotal ? Math.round(lastTotal * p.views / ptsTotal) : 0);
    } else if (range === '2M') {
      chartLabels = MONTHLY_LABELS.slice(-2);
      chartData   = monthly.slice(-2);
    } else if (range === '3M') {
      chartLabels = MONTHLY_LABELS.slice(-3);
      chartData   = monthly.slice(-3);
    } else {
      chartLabels = MONTHLY_LABELS;
      chartData   = monthly;
    }

    this.movieDetailChart = new Chart(canvas, {
      type: 'line',
      data: {
        labels: chartLabels,
        datasets: [{
          data: chartData,
          borderColor: '#c3a250',
          backgroundColor: 'rgba(195, 162, 80,0.12)',
          borderWidth: 2,
          pointRadius: 3,
          pointBackgroundColor: '#c3a250',
          tension: 0.35,
          fill: true,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : undefined,
        plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false } },
        scales: {
          x: {
            grid: { color: 'rgba(255,255,255,0.05)' },
            ticks: { color: '#666', font: { size: 11 } },
            border: { color: 'transparent' },
          },
          y: {
            grid: { color: 'rgba(255,255,255,0.05)' },
            ticks: { color: '#666', font: { size: 11 }, callback: v => ((v as number) / 1000).toFixed(0) + 'K' },
            border: { color: 'transparent' },
            beginAtZero: true,
          },
        },
      },
    });
  }

  private buildTrendChart(): void {
    const canvas = this.trendCanvas?.nativeElement;
    if (!canvas) return;
    this.trendChart?.destroy();

    const metric = this.selectedMetric();
    const tokens = getComputedStyle(canvas);
    const color = tokens.getPropertyValue('--ik-gold').trim();
    const fill = `rgb(${tokens.getPropertyValue('--ik-gold-rgb').trim()} / .12)`;
    const trend  = this.trendData();

    const rawValues = trend.map(r =>
      metric === 'earnings'  ? r.earnings  :
      metric === 'watchTime' ? r.watchTime :
      r.views
    );

    // Pad to at least 2 points so Chart.js draws a line, not a lone dot
    const labels = trend.length === 1
      ? ['', trend[0].label]
      : trend.map(r => r.label);
    const values = trend.length === 1
      ? [rawValues[0], rawValues[0]]
      : rawValues;

    const yTickFmt = (v: unknown): string =>
      metric === 'earnings'  ? this.fmt(v as number) :
      metric === 'watchTime' ? this.fmtNum(v as number) + 'h' :
      this.fmtNum(v as number);

    const tooltipFmt = (ctx: { raw: unknown }): string =>
      ' ' + (metric === 'earnings'  ? this.translate.instant('producerUi.dashboard.tooltip.earnings', { value: this.fmt(ctx.raw as number) }) :
             metric === 'watchTime' ? this.translate.instant('producerUi.dashboard.tooltip.watchTime', { value: (ctx.raw as number).toLocaleString() }) :
             this.translate.instant('producerUi.dashboard.tooltip.views', { value: this.fmtNum(ctx.raw as number) }));

    this.trendChart = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          data: values,
          borderColor: color,
          backgroundColor: fill,
          borderWidth: 2.5,
          pointRadius: 5,
          pointStyle: metric === 'watchTime' ? 'rectRot' : 'circle',
          borderDash: metric === 'watchTime' ? [6, 3] : [],
          pointBackgroundColor: color,
          pointBorderColor: '#0d0d0d',
          pointBorderWidth: 2,
          tension: 0.35,
          fill: true,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : undefined,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#1a1a1a',
            titleColor: '#999',
            bodyColor: '#fff',
            borderColor: '#333',
            borderWidth: 1,
            padding: 10,
            callbacks: { label: tooltipFmt },
          },
        },
        scales: {
          x: {
            grid: { color: 'rgba(255,255,255,0.05)' },
            ticks: { color: '#666', font: { size: 12 } },
            border: { color: 'transparent' },
          },
          y: {
            grid: { color: 'rgba(255,255,255,0.05)' },
            ticks: { color: '#666', font: { size: 11 }, callback: yTickFmt },
            border: { color: 'transparent' },
            beginAtZero: false,
          },
        },
      },
    });
  }

  private buildEarningsChart(): void {
    const canvas = this.earningsCanvas?.nativeElement;
    if (!canvas) return;
    this.earningsChart?.destroy();
    const isEarnings = this.earningsTab() === 'earnings';
    const trend  = this.trendData();
    const rawValues = isEarnings ? trend.map(r => r.earnings) : trend.map(r => r.views);

    const labels = trend.length === 1
      ? ['', trend[0].label]
      : trend.map(r => r.label);
    const values = trend.length === 1
      ? [rawValues[0], rawValues[0]]
      : rawValues;

    const gradientFn = (context: { chart: Chart }): CanvasGradient | string => {
      const { ctx, chartArea } = context.chart;
      if (!chartArea) return 'rgba(195, 162, 80,0.15)';
      const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
      gradient.addColorStop(0, 'rgba(195, 162, 80,0.55)');
      gradient.addColorStop(1, 'rgba(195, 162, 80,0)');
      return gradient;
    };

    this.earningsChart = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          data: values,
          borderColor: '#c3a250',
          backgroundColor: gradientFn as never,
          borderWidth: 2,
          pointRadius: 0,
          tension: 0.4,
          fill: true,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : undefined,
        plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false } },
        scales: {
          x: {
            grid: { color: 'rgba(255,255,255,0.05)' },
            ticks: { color: '#666', font: { size: 12 } },
            border: { color: 'transparent' },
          },
          y: {
            grid: { color: 'rgba(255,255,255,0.05)' },
            ticks: {
              color: '#666', font: { size: 11 },
              callback: v => isEarnings ? this.fmt(v as number) : this.fmtNum(v as number),
            },
            border: { color: 'transparent' },
            beginAtZero: true,
          },
        },
      },
    });
  }

  ngOnDestroy(): void {
    this.analyticsSub?.unsubscribe();
    this.trendChart?.destroy();
    this.earningsChart?.destroy();
    this.movieDetailChart?.destroy();
  }
}
