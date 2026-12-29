import { REPORT_CHART_FONT } from '../report-chart-font';
import { AdminServerPagerComponent } from '../../../shared/components/admin-server-pager.component';
import { ReportTablePageDirective } from '../report-table-page.directive';
import { ReportRequestState } from '../report-request-state';
import { ReportSpreadsheet } from '../report-spreadsheet';
import { ReportDates, resolveReportDates, validReportDates } from '../report-dates';
import {
  Component, Input, OnChanges, SimpleChanges, inject, signal, OnInit,
  AfterViewChecked, ViewChild, ElementRef, PLATFORM_ID, OnDestroy,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Subscription } from 'rxjs';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AdminService } from '../../../services/admin.service';
import { WithdrawalSummaryItem } from '../../../models/admin.interface';
import { DatePickerComponent, type DateRange } from '../../../../shared/components/date-picker/date-picker';
import {
  Chart, CategoryScale, LinearScale, Tooltip, Legend,
  BarElement, BarController,
} from 'chart.js';
import { kigaliDateString, toLocalDateString } from '../../../../shared/utils/local-date';

Chart.register(CategoryScale, LinearScale, Tooltip, Legend, BarElement, BarController);

@Component({
  selector: 'app-withdrawal-summary',
  standalone: true,
  imports: [AdminServerPagerComponent, ReportTablePageDirective, CommonModule, DatePickerComponent, TranslatePipe],
  templateUrl: './withdrawal-summary.component.html',
  styleUrl: './withdrawal-summary.component.scss',
})
export class WithdrawalSummaryComponent implements OnInit, OnChanges, AfterViewChecked, OnDestroy {
  private readonly adminService = inject(AdminService);
  private readonly translate    = inject(TranslateService);
  private readonly platformId   = inject(PLATFORM_ID);

  dateFrom = signal<string>(this.defaultFrom());
  dateTo   = signal<string>(kigaliDateString());

  summary   = signal<WithdrawalSummaryItem[]>([]);
  private readonly request = new ReportRequestState();
  readonly isLoading = this.request.loading;
  readonly hasError = this.request.failed;
  readonly refreshing = this.request.refreshing;

  @ViewChild('canvas') canvas!: ElementRef<HTMLCanvasElement>;
  private chart: Chart | null = null;
  private needsBuild = false;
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
    this.chart?.destroy();
    this.chart = null;
    const query = this.queryKey();
    this.request.start(query);
    this.summary.set([]);
    this.needsBuild = false;
    this.sub = this.adminService.getWithdrawalSummary(
      this.dateFrom() || undefined,
      this.dateTo()   || undefined,
    ).subscribe({
      next: (data) => {
        this.summary.set(data.trend ?? []);
        this.request.complete(query);
        this.needsBuild = true;
      },
      error: () => this.request.fail(),
    });
  }

  ngAfterViewChecked(): void {
    if (!this.needsBuild || !isPlatformBrowser(this.platformId) || !this.canvas?.nativeElement) return;
    this.needsBuild = false;
    this.buildChart();
  }

  private buildChart(): void {
    this.chart?.destroy();
    if (!this.canvas?.nativeElement) return;
    const data   = this.summary();
    const labels = data.map(d => this.shortMonth(d.month));
    const colors = ['#c3a250', '#f3d693', '#e5e5e5', '#aa9a75', '#c47c69', '#a6a6a6'];
    this.chart = new Chart(this.canvas.nativeElement, {
      type: 'bar',
      data: {
        labels,
        datasets: this.statuses.map((status, index) => ({
          label: this.translate.instant('admin.reports.withdrawalSummary.' + status),
          data: data.map(row => row[status] ?? null),
          backgroundColor: colors[index],
          borderRadius: 4,
        })),
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#b3b3b3', font: REPORT_CHART_FONT, usePointStyle: true, pointStyleWidth: 8 } },
          tooltip: {
            titleFont: REPORT_CHART_FONT, bodyFont: REPORT_CHART_FONT,
            backgroundColor: '#1c1c1c', borderColor: '#333', borderWidth: 1,
            titleColor: '#888', bodyColor: '#e5e5e5', mode: 'index' as const,
          },
        },
        scales: {
          x: { ticks: { color: '#b3b3b3', font: REPORT_CHART_FONT }, grid: { display: false }, border: { display: false } },
          y: { ticks: { color: '#b3b3b3', font: REPORT_CHART_FONT }, grid: { color: 'rgba(255,255,255,0.04)' }, border: { display: false } },
        },
      },
    });
  }

  readonly statuses = ['completed', 'approved', 'processing', 'pending', 'rejected', 'failed'] as const;

  private queryKey(): string {
    return JSON.stringify([this.dateFrom(), this.dateTo()]);
  }

  private readonly spreadsheet = new ReportSpreadsheet();

  canExport(): boolean {
    return !this.spreadsheet.busy() && this.request.readyFor(this.queryKey()) && this.summary().length > 0;
  }

  async export(): Promise<void> {
    if (!this.canExport()) return;
    const filename = `withdrawal_summary_${this.dateFrom()}_${this.dateTo()}.xlsx`;
    const dateLabel = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const rows: (string | number)[][] = [
      [this.translate.instant('admin.reports.withdrawalSummary.exportTitle')],
      [this.translate.instant('admin.reports.generated', { date: dateLabel })],
      [this.dateFrom(), this.dateTo(), 'Africa/Kigali'],
      [],
      [this.translate.instant('admin.reports.withdrawalSummary.colMonth'), ...this.statuses.map(status => this.translate.instant('admin.reports.withdrawalSummary.' + status)), this.translate.instant('admin.reports.withdrawalSummary.colTotalRequests')],
      ...this.summary().map(d => [d.month, ...this.statuses.map(status => d[status] ?? '—'), d.request_count]),
    ];
    await this.spreadsheet.write(rows, [16, 14, 14, 14, 14, 14, 14, 16], this.translate.instant('admin.reports.withdrawalSummary.sheetName'), filename);
  }

  private defaultFrom(): string { return resolveReportDates('1Y').start; }

  private shortMonth(s: string): string {
    if (!s) return '';
    return new Date(s).toLocaleDateString(this.translate.getCurrentLang() || 'en', { month: 'short', year: '2-digit', timeZone: 'Africa/Kigali' });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.chart?.destroy();
  }
}
