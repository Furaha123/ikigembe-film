import { AdminServerPagerComponent } from '../../../shared/components/admin-server-pager.component';
import { ReportTablePageDirective } from '../report-table-page.directive';
import { ReportRequestState } from '../report-request-state';
import { ReportSpreadsheet } from '../report-spreadsheet';
import { ReportDates, resolveReportDates, validReportDates } from '../report-dates';
import {
  Component, Input, OnChanges, SimpleChanges, inject, signal, OnInit, OnDestroy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AdminService } from '../../../services/admin.service';
import { TopMovieItem } from '../../../models/admin.interface';
import { DatePickerComponent, type DateRange } from '../../../../shared/components/date-picker/date-picker';
import { kigaliDateString, toLocalDateString } from '../../../../shared/utils/local-date';

@Component({
  selector: 'app-top-movies',
  standalone: true,
  imports: [AdminServerPagerComponent, ReportTablePageDirective, CommonModule, DatePickerComponent, TranslatePipe],
  templateUrl: './top-movies.component.html',
  styleUrl: './top-movies.component.scss',
})
export class TopMoviesComponent implements OnInit, OnChanges, OnDestroy {
  private readonly adminService = inject(AdminService);
  private readonly translate    = inject(TranslateService);

  dateFrom = signal<string>(this.defaultFrom());
  dateTo   = signal<string>(kigaliDateString());

  movies    = signal<TopMovieItem[]>([]);
  private readonly request = new ReportRequestState();
  readonly isLoading = this.request.loading;
  readonly hasError = this.request.failed;
  readonly refreshing = this.request.refreshing;
  sort: 'revenue' | 'views' = 'revenue';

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
    this.movies.set([]);
    this.sub = this.adminService.getTopMovies(
      10,
      this.sort,
      this.dateFrom() || undefined,
      this.dateTo()   || undefined,
    ).subscribe({
      next:  (data) => { this.movies.set(data.results ?? []); this.request.complete(query); },
      error: () => this.request.fail(),
    });
  }

  switchSort(sort: 'revenue' | 'views'): void {
    if (this.sort === sort) return;
    this.sort = sort;
    this.load();
  }

  getBarWidth(movie: TopMovieItem): number {
    const list = this.movies();
    if (!list.length) return 0;
    const max = Math.max(...list.map(m => this.sort === 'revenue' ? m.total_revenue : m.views));
    if (max <= 0) return 0;
    return Math.max(0, Math.round(((this.sort === 'revenue' ? movie.total_revenue : movie.views) / max) * 100));
  }

  private queryKey(): string {
    return JSON.stringify([this.dateFrom(), this.dateTo(), this.sort]);
  }

  private readonly spreadsheet = new ReportSpreadsheet();

  canExport(): boolean {
    return !this.spreadsheet.busy() && this.request.readyFor(this.queryKey()) && this.movies().length > 0;
  }

  async export(): Promise<void> {
    if (!this.canExport()) return;
    const filename = `top_movies_${this.dateFrom()}_${this.dateTo()}.xlsx`;
    const dateLabel = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const rows: (string | number)[][] = [
      [this.translate.instant('admin.reports.topMovies.exportTitle')],
      [this.translate.instant('admin.reports.generated', { date: dateLabel })],
      [this.dateFrom(), this.dateTo(), 'Africa/Kigali'],
      [this.translate.instant('admin.reports.topMovies.' + (this.sort === 'revenue' ? 'byRevenue' : 'byViews'))],
      [this.translate.instant('admin.reports.topMovies.subtitle')],
      [],
      [this.translate.instant('admin.reports.topMovies.colRank'), this.translate.instant('admin.reports.topMovies.colTitle'), this.translate.instant('admin.reports.topMovies.colProducer'), this.translate.instant('admin.reports.topMovies.colViews'), this.translate.instant('admin.reports.topMovies.colPurchases'), this.translate.instant('admin.reports.topMovies.colRevenueRwf'), this.translate.instant('admin.reports.topMovies.colProducerShareRwf'),
        this.translate.instant('admin.reports.topMovies.lifetimeViewers'), this.translate.instant('admin.reports.topMovies.lifetimeWatch'),
        this.translate.instant('admin.reports.topMovies.lifetimeCompletionFraction')],
      ...this.movies().map((m, i) => [
        i + 1, m.title, m.producer, m.views, m.purchase_count, m.total_revenue, m.producer_share, m.unique_viewers,
        m.avg_watch_time_minutes > 0 ? m.avg_watch_time_minutes : '—', m.unique_viewers > 0 ? m.completion_rate : '—',
      ]),
    ];
    await this.spreadsheet.write(rows, [6, 30, 22, 15, 16, 20, 24, 24, 30, 27], this.translate.instant('admin.reports.topMovies.sheetName'), filename);
  }

  fmt(n: number): string {
    return `RWF ${new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format(n)}`;
  }

  private defaultFrom(): string { return resolveReportDates('1Y').start; }

  ngOnDestroy(): void { this.sub?.unsubscribe(); }
}
