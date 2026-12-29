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
import { UserGrowthItem } from '../../../models/admin.interface';
import { DatePickerComponent, type DateRange } from '../../../../shared/components/date-picker/date-picker';
import {
  Chart, CategoryScale, LinearScale, Tooltip, Legend,
  BarElement, BarController,
} from 'chart.js';
import { kigaliDateString, toLocalDateString } from '../../../../shared/utils/local-date';

Chart.register(CategoryScale, LinearScale, Tooltip, Legend, BarElement, BarController);

@Component({
  selector: 'app-user-growth',
  standalone: true,
  imports: [AdminServerPagerComponent, ReportTablePageDirective, CommonModule, DatePickerComponent, TranslatePipe],
  templateUrl: './user-growth.component.html',
  styleUrl: './user-growth.component.scss',
})
export class UserGrowthComponent implements OnInit, OnChanges, AfterViewChecked, OnDestroy {
  private readonly adminService = inject(AdminService);
  private readonly translate    = inject(TranslateService);
  private readonly platformId   = inject(PLATFORM_ID);

  dateFrom = signal<string>(this.defaultFrom());
  dateTo   = signal<string>(kigaliDateString());

  growth    = signal<UserGrowthItem[]>([]);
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
    this.growth.set([]);
    this.needsBuild = false;
    this.sub = this.adminService.getUserGrowth(
      this.dateFrom() || undefined,
      this.dateTo()   || undefined,
    ).subscribe({
      next: (data) => {
        this.growth.set(data.trend ?? []);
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
    const data   = this.growth();
    const labels = data.map(d => this.shortMonth(d.month));
    this.chart = new Chart(this.canvas.nativeElement, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: this.translate.instant('admin.reports.userGrowth.viewers'),   data: data.map(d => d.viewers),   backgroundColor: '#d8d3c8',  borderRadius: 5, borderSkipped: false as const },
          { label: this.translate.instant('admin.reports.userGrowth.colActiveUsers'), data: data.map(d => d.active_users), backgroundColor: '#a68a51', borderRadius: 5 },
          { label: this.translate.instant('admin.reports.userGrowth.colPayingUsers'), data: data.map(d => d.paying_users), backgroundColor: '#99948c', borderRadius: 5 },
          { label: this.translate.instant('admin.reports.userGrowth.producers'), data: data.map(d => d.producers), backgroundColor: 'rgba(195,162,80,0.75)', borderRadius: 5, borderSkipped: false as const },
        ],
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

  private queryKey(): string {
    return JSON.stringify([this.dateFrom(), this.dateTo()]);
  }

  private readonly spreadsheet = new ReportSpreadsheet();

  canExport(): boolean {
    return !this.spreadsheet.busy() && this.request.readyFor(this.queryKey()) && this.growth().length > 0;
  }

  async export(): Promise<void> {
    if (!this.canExport()) return;
    const filename = `user_growth_${this.dateFrom()}_${this.dateTo()}.xlsx`;
    const dateLabel = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const rows: (string | number)[][] = [
      [this.translate.instant('admin.reports.userGrowth.exportTitle')],
      [this.translate.instant('admin.reports.generated', { date: dateLabel })],
      [this.dateFrom(), this.dateTo(), 'Africa/Kigali'],
      [],
      [this.translate.instant('admin.reports.userGrowth.colMonth'), this.translate.instant('admin.reports.userGrowth.viewers'), this.translate.instant('admin.reports.userGrowth.producers'), this.translate.instant('admin.reports.userGrowth.colTotal'), this.translate.instant('admin.reports.userGrowth.colActiveUsers'), this.translate.instant('admin.reports.userGrowth.colPayingUsers')],
      ...this.growth().map(d => [d.month, d.viewers, d.producers, d.total, d.active_users, d.paying_users]),
    ];
    await this.spreadsheet.write(rows, [16, 12, 12, 10], this.translate.instant('admin.reports.userGrowth.sheetName'), filename);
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
