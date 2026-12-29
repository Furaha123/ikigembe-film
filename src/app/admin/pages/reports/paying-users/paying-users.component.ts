import { AdminServerPagerComponent } from '../../../shared/components/admin-server-pager.component';
import { REPORT_PAGE_SIZE, ReportTablePageDirective } from '../report-table-page.directive';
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
import { PayingUserItem, PayingUsersReport } from '../../../models/admin.interface';
import { DatePickerComponent, type DateRange } from '../../../../shared/components/date-picker/date-picker';
import { kigaliDateString, toLocalDateString } from '../../../../shared/utils/local-date';

@Component({
  selector: 'app-paying-users',
  standalone: true,
  imports: [AdminServerPagerComponent, ReportTablePageDirective, CommonModule, DatePickerComponent, TranslatePipe],
  templateUrl: './paying-users.component.html',
  styleUrl: './paying-users.component.scss',
})
export class PayingUsersComponent implements OnInit, OnChanges, OnDestroy {
  private readonly adminService = inject(AdminService);
  private readonly translate    = inject(TranslateService);

  dateFrom = signal<string>(this.defaultFrom());
  dateTo   = signal<string>(kigaliDateString());

  users      = signal<PayingUserItem[]>([]);
  private readonly request = new ReportRequestState();
  readonly isLoading = this.request.loading;
  readonly hasError = this.request.failed;
  readonly refreshing = this.request.refreshing;
  readonly pageSize = REPORT_PAGE_SIZE;
  page       = signal(1);
  totalPages = signal(1);
  totalUsers = signal(0);
  expandedId = signal<number | null>(null);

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
    this.page.set(1);
    this.load();
  }

  load(): void {
    this.sub?.unsubscribe();
    const query = this.queryKey();
    this.request.start(query);
    this.users.set([]);
    this.expandedId.set(null);
    this.sub = this.adminService.getPayingUsers(
      this.page(),
      this.dateFrom() || undefined,
      this.dateTo()   || undefined,
      this.pageSize,
    ).subscribe({
      next: (data: PayingUsersReport) => {
        this.page.set(data.page);
        this.users.set(data.results ?? []);
        this.totalPages.set(data.total_pages ?? 1);
        this.totalUsers.set(data.total_paying_users ?? 0);
        this.request.complete(this.queryKey());
      },
      error: () => this.request.fail(),
    });
  }

  goToPage(p: number): void {
    if (!Number.isInteger(p) || p < 1 || p > this.totalPages() || p === this.page()) return;
    this.page.set(p);
    this.load();
  }

  toggleExpand(id: number): void {
    this.expandedId.set(this.expandedId() === id ? null : id);
  }

  private queryKey(): string {
    return JSON.stringify([this.dateFrom(), this.dateTo(), this.page()]);
  }

  private readonly spreadsheet = new ReportSpreadsheet();

  canExport(): boolean {
    return !this.spreadsheet.busy() && this.request.readyFor(this.queryKey()) && this.users().length > 0;
  }

  async export(): Promise<void> {
    if (!this.canExport()) return;
    const filename = `paying_users_${this.dateFrom()}_${this.dateTo()}.xlsx`;
    const dateLabel = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const rows: (string | number | null)[][] = [
      [this.translate.instant('admin.reports.payingUsers.exportTitle')],
      [this.translate.instant('admin.reports.generated', { date: dateLabel })],
      [this.dateFrom(), this.dateTo(), 'Africa/Kigali'],
      [this.translate.instant('admin.reports.payingUsers.exportTotal', { count: this.users().length })],
      [this.translate.instant('admin.reports.workspace.currentPage'), this.page()],
      [],
      [this.translate.instant('admin.reports.payingUsers.colName'), this.translate.instant('admin.reports.payingUsers.colEmail'), this.translate.instant('admin.reports.payingUsers.colPhone'), this.translate.instant('admin.reports.payingUsers.colMovieTitle'), this.translate.instant('admin.reports.payingUsers.colAmountRwf'), this.translate.instant('admin.reports.payingUsers.colStatus'), this.translate.instant('admin.reports.payingUsers.colPaidAt')],
      ...this.users().flatMap(u =>
        u.payments.length
          ? u.payments.map(p => [
              u.name, u.email ?? '', u.phone_number ?? '',
              p.movie_title, p.amount, p.status,
              p.paid_at ? new Date(p.paid_at).toLocaleString('en-GB') : '',
            ])
          : [[u.name, u.email ?? '', u.phone_number ?? '', '', '', '', '']],
      ),
    ];
    await this.spreadsheet.write(rows, [24, 28, 18, 30, 14, 12, 20], this.translate.instant('admin.reports.payingUsers.sheetName'), filename);
  }

  fmt(n: number): string {
    return `RWF ${new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format(n)}`;
  }

  private defaultFrom(): string { return resolveReportDates('1Y').start; }

  ngOnDestroy(): void { this.sub?.unsubscribe(); }
}
