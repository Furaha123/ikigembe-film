import {
  ChangeDetectionStrategy, Component, inject, signal, computed, input, OnInit, afterRenderEffect, viewChild,
  ElementRef, PLATFORM_ID, OnDestroy,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Subscription } from 'rxjs';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AdminService } from '../../../services/admin.service';
import { RevenueTrendItem } from '../../../models/admin.interface';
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
  imports: [CommonModule, DatePickerComponent, TranslatePipe, ReportMetricComponent],
  templateUrl: './revenue-trend.component.html',
  styleUrl: './revenue-trend.component.scss',
})
export class RevenueTrendComponent implements OnInit, OnDestroy {
  private readonly adminService = inject(AdminService);
  private readonly translate    = inject(TranslateService);
  private readonly platformId   = inject(PLATFORM_ID);

  readonly embedded = input(false);
  readonly showChart = input(true);

  dateFrom = signal<string>(this.defaultFrom());
  dateTo   = signal<string>(kigaliDateString());

  trend      = signal<RevenueTrendItem[]>([]);
  isLoading  = signal(true);
  hasError   = signal(false);
  activeTab = signal<'revenue' | 'commission' | 'producer'>('revenue');

  totalRevenue   = computed(() => this.trend().reduce((s, d) => s + d.total_revenue, 0));
  totalComm      = computed(() => this.trend().reduce((s, d) => s + d.platform_commission, 0));
  totalProd      = computed(() => this.trend().reduce((s, d) => s + d.producer_share, 0));
  totalPartner = computed(() => this.trend().reduce((s, d) => s + (d.other_partner_share ?? 0), 0));
  totalPurchases = computed(() => this.trend().reduce((s, d) => s + d.purchase_count, 0));

  readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private chart: Chart | null = null;
  private sub: Subscription | null = null;

  ngOnInit(): void { this.load(); }

  onDateRangeChange(range: DateRange): void {
    if (range.start) this.dateFrom.set(toLocalDateString(range.start));
    if (range.end)   this.dateTo.set(toLocalDateString(range.end));
    if (range.start && range.end) this.load();
  }

  setDateRange(from: string, to: string): void {
    this.dateFrom.set(from);
    this.dateTo.set(to);
    this.load();
  }

  load(): void {
    this.sub?.unsubscribe();
    this.isLoading.set(true);
    this.hasError.set(false);
    this.sub = this.adminService.getRevenueTrend(
      'monthly',
      this.dateFrom() || undefined,
      this.dateTo()   || undefined,
    ).subscribe({
      next: (data) => {
        this.trend.set(data.trend ?? []);
        this.isLoading.set(false);
      },
      error: () => { this.isLoading.set(false); this.hasError.set(true); },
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

  switchTab(tab: 'revenue' | 'commission' | 'producer'): void {
    this.activeTab.set(tab);
  }

  private buildChart(): void {
    this.chart?.destroy();
    this.chart = null;
    const canvas = this.canvas()?.nativeElement;
    if (!canvas || this.isLoading()) return;
    const data = this.timeline();
    const labels = data.map(d => this.shortMonth(d.period));
    const colorMap = { revenue: '#c3a250', commission: '#818cf8', producer: '#34d399' };
    const labelMap = { revenue: this.translate.instant('admin.reports.revenueTrend.totalRevenue'), commission: this.translate.instant('admin.reports.revenueTrend.platformCommission'), producer: this.translate.instant('admin.reports.revenueTrend.producerShare') };
    const dataMap  = {
      revenue:    data.map(d => d.row?.total_revenue ?? null),
      commission: data.map(d => d.row?.platform_commission ?? null),
      producer:   data.map(d => d.row?.producer_share ?? null),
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
            backgroundColor: '#1c1c1c', borderColor: '#333', borderWidth: 1,
            titleColor: '#b3b3b3', bodyColor: '#e5e5e5', padding: 10,
            callbacks: { label: (ctx) => `${ctx.dataset.label}: ${this.exactCurrency(ctx.parsed.y ?? 0)}` },
          },
        },
        scales: {
          x: { ticks: { color: '#b3b3b3', font: { size: 11 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 }, grid: { display: false }, border: { display: false } },
          y: {
            beginAtZero: true, grace: '8%',
            title: { display: true, text: 'RWF', color: '#b3b3b3' },
            ticks: { color: '#b3b3b3', font: { size: 11 }, callback: (v) => Number(v) >= 1000 ? (Number(v)/1000).toFixed(1)+'K' : String(v) },
            grid: { color: 'rgba(255,255,255,0.04)' }, border: { display: false },
          },
        },
      },
    });
  }

  async export(): Promise<void> {
    if (this.isLoading() || this.hasError()) return;
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(this.exportRows());
    ws['!cols'] = [{ wch: 20 }, { wch: 32 }, { wch: 28 }, { wch: 45 }, { wch: 18 }, { wch: 27 }];
    XLSX.utils.book_append_sheet(wb, ws, this.translate.instant('admin.reports.revenueTrend.sheetName'));
    XLSX.writeFile(wb, `revenue_trend_${kigaliDateString()}.xlsx`);
  }

  exportRows(): (string | number)[][] {
    const dateLabel = kigaliDateString();
    return [
      [this.translate.instant('admin.reports.revenueTrend.exportTitle')],
      [this.translate.instant('admin.reports.generated', { date: dateLabel })],
      [this.translate.instant('admin.reports.revenueTrend.subtitle')],
      [],
      [this.translate.instant('admin.reports.revenueTrend.period'), this.translate.instant('admin.reports.revenueTrend.colTotalRevenueRwf'), this.translate.instant('admin.reports.revenueTrend.colProducerShareRwf'), this.translate.instant('admin.reports.revenueTrend.colCommissionRwf'), this.translate.instant('admin.reports.revenueTrend.purchases'), this.translate.instant('admin.reports.revenueTrend.partners')],
      ...this.sortedRows().map(d => [
        this.monthLabel(d.period_date ?? d.period_start),
        d.total_revenue, d.producer_share, d.platform_commission, d.purchase_count, d.other_partner_share ?? '—',
      ]),
      [],
      [this.translate.instant('admin.reports.revenueTrend.exportTotals'), this.totalRevenue(), this.totalProd(), this.totalComm(), this.totalPurchases(), this.partnerTotals()],
    ];
  }

  exactCurrency(value: number): string {
    return 'RWF ' + new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format(value);
  }

  private defaultFrom(): string {
    const day = new Date(kigaliDateString());
    day.setUTCFullYear(day.getUTCFullYear() - 1);
    return day.toISOString().slice(0, 10);
  }

  partnerTotals(): string | number {
    return this.trend().every(row => row.other_partner_share != null) ? this.totalPartner() : '—';
  }

  monthLabel(s: string): string {
    return new Date(s.slice(0, 10) + 'T00:00:00Z').toLocaleDateString(undefined, {
      month: 'long', year: 'numeric', timeZone: 'UTC',
    });
  }

  private shortMonth(s: string): string {
    if (!s) return '';
    return new Date(s.slice(0, 10) + 'T00:00:00Z').toLocaleDateString(undefined, { month: 'short', year: '2-digit', timeZone: 'UTC' });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.chart?.destroy();
  }
}
