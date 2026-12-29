import { REPORT_CHART_FONT } from '../report-chart-font';
import { AdminServerPagerComponent } from '../../../shared/components/admin-server-pager.component';
import { ReportTablePageDirective } from '../report-table-page.directive';
import { ReportRequestState } from '../report-request-state';
import { ReportSpreadsheet } from '../report-spreadsheet';
import { ReportDates, resolveReportDates, validReportDates } from '../report-dates';
import {
  ChangeDetectionStrategy, Component, Input, OnChanges, SimpleChanges, inject, signal, computed, input, OnInit, afterRenderEffect, viewChild,
  ElementRef, PLATFORM_ID, OnDestroy,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Subscription } from 'rxjs';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AdminService } from '../../../services/admin.service';
import { RevenueTrendItem, RevenueTrendSummary } from '../../../models/admin.interface';
import { DatePickerComponent, type DateRange } from '../../../../shared/components/date-picker/date-picker';
import {
  Chart, CategoryScale, LinearScale, Tooltip, Legend,
  LineController, LineElement, PointElement, Filler,
} from 'chart.js';
import { ReportMetricComponent } from '../report-metric.component';
import { kigaliDateString, toLocalDateString } from '../../../../shared/utils/local-date';

Chart.register(CategoryScale, LinearScale, Tooltip, Legend, LineController, LineElement, PointElement, Filler);

@Component({
  selector: 'app-revenue-trend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdminServerPagerComponent, ReportTablePageDirective, CommonModule, DatePickerComponent, TranslatePipe, ReportMetricComponent],
  templateUrl: './revenue-trend.component.html',
  styleUrl: './revenue-trend.component.scss',
})
export class RevenueTrendComponent implements OnInit, OnChanges, OnDestroy {
  private readonly adminService = inject(AdminService);
  private readonly translate    = inject(TranslateService);
  private readonly platformId   = inject(PLATFORM_ID);

  readonly embedded = input(false);
  readonly showChart = input(true);

  dateFrom = signal<string>(this.defaultFrom());
  dateTo   = signal<string>(kigaliDateString());

  trend      = signal<RevenueTrendItem[]>([]);
  private readonly request = new ReportRequestState();
  readonly isLoading = this.request.loading;
  readonly hasError = this.request.failed;
  readonly refreshing = this.request.refreshing;
  activeTab = signal<'revenue' | 'commission' | 'producer' | 'partners' | 'purchases'>('revenue');

  readonly summary = signal<RevenueTrendSummary | undefined>(undefined);
  readonly totalRevenue = computed(() => this.summary()?.total_revenue);
  readonly totalComm = computed(() => this.summary()?.platform_commission);
  readonly totalProd = computed(() => this.summary()?.producer_share);
  readonly totalPartner = computed(() => this.summary()?.other_partner_share);
  readonly totalPurchases = computed(() => this.summary()?.purchase_count);

  readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private chart: Chart | null = null;
  private sub: Subscription | null = null;

  @Input() appliedRange?: ReportDates;

  ngOnInit(): void {
    if (this.appliedRange) this.setDateRange(this.appliedRange.start, this.appliedRange.end);
    else this.load();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['appliedRange'] && !changes['appliedRange'].firstChange && this.appliedRange) {
      this.setDateRange(this.appliedRange.start, this.appliedRange.end);
    }
  }

  onDateRangeChange(range: DateRange): void {
    if (!range.start || !range.end) return;
    const dates = { start: toLocalDateString(range.start), end: toLocalDateString(range.end) };
    if (validReportDates(dates)) this.setDateRange(dates.start, dates.end);
  }

  setDateRange(from: string, to: string): void {
    this.dateFrom.set(from);
    this.dateTo.set(to);
    this.load();
  }

  load(): void {
    this.sub?.unsubscribe();
    const query = this.queryKey();
    this.request.start(query);
    this.trend.set([]);
    this.summary.set(undefined);
    this.sub = this.adminService.getRevenueTrend(
      'monthly',
      this.dateFrom() || undefined,
      this.dateTo()   || undefined,
    ).subscribe({
      next: (data) => {
        this.trend.set(data.trend ?? []);
        this.summary.set(data.summary);
        this.request.complete(query);
      },
      error: () => this.request.fail(),
    });
  }

  constructor() {
    afterRenderEffect(() => {
      this.canvas(); this.timeline(); this.activeTab(); this.isLoading();
      if (isPlatformBrowser(this.platformId)) this.buildChart();
    });
  }

  readonly sortKey = signal<'period_start' | 'total_revenue' | 'producer_share' | 'platform_commission' | 'purchase_count' | 'other_partner_share'>('period_start');
  readonly sortDirection = signal<'ascending' | 'descending'>('ascending');
  readonly sortedRows = computed(() => {
    const key = this.sortKey();
    const direction = this.sortDirection() === 'ascending' ? 1 : -1;
    return [...this.trend()].sort((a, b) => direction * (key === 'period_start'
      ? a.period_start.localeCompare(b.period_start) : Number(a[key] ?? 0) - Number(b[key] ?? 0)));
  });
  readonly tableColumns = [
    { key: 'period_start', label: 'period' }, { key: 'total_revenue', label: 'totalRevenue' },
    { key: 'producer_share', label: 'producerShare' }, { key: 'platform_commission', label: 'commission' },
    { key: 'purchase_count', label: 'purchases' }, { key: 'other_partner_share', label: 'partners' },
  ] as const;
  readonly timeline = computed(() => this.trend().map(row => ({
    period: row.period_date ?? row.period_start.slice(0, 10), row,
  })));

  sortBy(key: typeof this.tableColumns[number]['key']): void {
    if (this.sortKey() === key) this.sortDirection.update(value => value === 'ascending' ? 'descending' : 'ascending');
    else { this.sortKey.set(key); this.sortDirection.set('ascending'); }
  }

  switchTab(tab: 'revenue' | 'commission' | 'producer' | 'partners' | 'purchases'): void {
    this.activeTab.set(tab);
  }

  private buildChart(): void {
    this.chart?.destroy();
    this.chart = null;
    const canvas = this.canvas()?.nativeElement;
    if (!canvas || this.isLoading()) return;
    const data = this.timeline();
    const labels = data.map(d => this.shortMonth(d.period));
    const colorMap = { revenue: '#c3a250', commission: '#e5e5e5', producer: '#f3d693', partners: '#b1a289', purchases: '#c3a250' };
    const labelMap = { revenue: this.translate.instant('admin.reports.revenueTrend.totalRevenue'), commission: this.translate.instant('admin.reports.revenueTrend.platformCommission'), producer: this.translate.instant('admin.reports.revenueTrend.producerShare'), partners: this.translate.instant('admin.reports.revenueTrend.partners'), purchases: this.translate.instant('admin.reports.revenueTrend.purchases') };
    const dataMap  = {
      revenue:    data.map(d => d.row?.total_revenue ?? null),
      commission: data.map(d => d.row?.platform_commission ?? null),
      producer:   data.map(d => d.row?.producer_share ?? null),
      partners: data.map(d => d.row.other_partner_share ?? null),
      purchases: data.map(d => d.row.purchase_count),
    };
    const color = colorMap[this.activeTab()];
    this.chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: labelMap[this.activeTab()],
          data: dataMap[this.activeTab()],
          borderColor: color,
          backgroundColor: color + '14',
          fill: true, tension: 0.15, spanGaps: false, cubicInterpolationMode: 'monotone',
          pointRadius: 4, pointHoverRadius: 7,
          pointBackgroundColor: color, pointBorderColor: '#0f0f0f', pointBorderWidth: 2,
          borderWidth: 2.5,
        }],
      },
      options: {
        // A delayed Chart.js resize can run after the canvas has been destroyed.
        responsive: true, maintainAspectRatio: false, animation: false, resizeDelay: 0,
        layout: { padding: { top: 8, right: 12 } },
        interaction: { mode: 'index' as const, intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            titleFont: REPORT_CHART_FONT, bodyFont: REPORT_CHART_FONT,
            backgroundColor: '#1c1c1c', borderColor: '#333', borderWidth: 1,
            titleColor: '#b3b3b3', bodyColor: '#e5e5e5', padding: 10,
            callbacks: { label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y == null ? '—' : this.activeTab() === 'purchases' ? new Intl.NumberFormat().format(ctx.parsed.y) : this.exactCurrency(ctx.parsed.y)}` },
          },
        },
        scales: {
          x: { ticks: { color: '#b3b3b3', font: REPORT_CHART_FONT, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 }, grid: { display: false }, border: { display: false } },
          y: {
            beginAtZero: true, grace: '8%',
            title: { display: this.activeTab() !== 'purchases', text: 'RWF', color: '#b3b3b3' },
            ticks: { color: '#b3b3b3', font: REPORT_CHART_FONT, callback: (v) => new Intl.NumberFormat(this.translate.getCurrentLang() || 'en', { notation: 'compact', maximumFractionDigits: 1 }).format(Number(v)) },
            grid: { color: 'rgba(255,255,255,0.04)' }, border: { display: false },
          },
        },
      },
    });
  }

  private queryKey(): string {
    return JSON.stringify([this.dateFrom(), this.dateTo()]);
  }

  private readonly spreadsheet = new ReportSpreadsheet();

  canExport(): boolean {
    return !this.spreadsheet.busy() && this.request.readyFor(this.queryKey()) && this.trend().length > 0;
  }

  async export(): Promise<void> {
    if (!this.canExport()) return;
    const filename = `revenue_trend_${this.dateFrom()}_${this.dateTo()}.xlsx`;
    const rows = this.exportRows();
    await this.spreadsheet.write(rows, [20, 32, 28, 45, 18, 27], this.translate.instant('admin.reports.revenueTrend.sheetName'), filename);
  }

  exportRows(): (string | number)[][] {
    const dateLabel = kigaliDateString();
    return [
      [this.translate.instant('admin.reports.revenueTrend.exportTitle')],
      [this.translate.instant('admin.reports.generated', { date: dateLabel })],
      [this.translate.instant('admin.reports.revenueTrend.subtitle')],
      [this.dateFrom(), this.dateTo(), 'Africa/Kigali'],
      [this.translate.instant('admin.reports.revenueTrend.period'), this.translate.instant('admin.reports.revenueTrend.colTotalRevenueRwf'), this.translate.instant('admin.reports.revenueTrend.colProducerShareRwf'), this.translate.instant('admin.reports.revenueTrend.colCommissionRwf'), this.translate.instant('admin.reports.revenueTrend.purchases'), this.translate.instant('admin.reports.revenueTrend.partners')],
      ...this.sortedRows().map(d => [
        this.monthLabel(d.period_date ?? d.period_start),
        d.total_revenue, d.producer_share, d.platform_commission, d.purchase_count, d.other_partner_share ?? '—',
      ]),
      [this.translate.instant('admin.reports.revenueTrend.exportTotals'), this.totalRevenue() ?? '—', this.totalProd() ?? '—', this.totalComm() ?? '—',
        this.totalPurchases() ?? '—', this.totalPartner() ?? '—'],
    ];
  }

  exactCurrency(value: number | undefined): string {
    if (value === undefined) return '—';
    return 'RWF ' + new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format(value);
  }

  private defaultFrom(): string { return resolveReportDates('1Y').start; }

  monthLabel(s: string): string {
    return new Date(s.slice(0, 10) + 'T00:00:00Z').toLocaleDateString(this.translate.getCurrentLang() || 'en', {
      month: 'long', year: 'numeric', timeZone: 'UTC',
    });
  }

  private shortMonth(s: string): string {
    if (!s) return '';
    return new Date(s.slice(0, 10) + 'T00:00:00Z').toLocaleDateString(this.translate.getCurrentLang() || 'en', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.chart?.destroy();
  }
}
