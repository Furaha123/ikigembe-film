import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy, Component, ElementRef, InjectionToken, NgZone, OnDestroy, OnInit,
  afterRenderEffect, computed, inject, signal, viewChild,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { ADMIN_FULL } from '../../../core/access/admin-access';
import { AdminPermissionState } from '../../../core/access/admin-permission-state';
import {
  ABUSE_CATEGORIES, AbuseCategory, AbusePriority, AbuseQueueFilters, AbuseReportService,
  AbuseStatus, AbuseTargetType, AdminAbuseReport, AdminAbuseReportDetail,
} from '../../../core/services/abuse-report.service';
import { ActionMenuComponent, ActionMenuItem } from '../../../shared/components/action-menu/action-menu.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ToastComponent } from '../../../shared/components/toast/toast.component';
import { ToastService } from '../../../shared/services/toast.service';

export const ABUSE_REVIEW_THRESHOLDS = new InjectionToken<Readonly<Record<AbusePriority, number>>>(
  'Pending report review thresholds in hours',
  { providedIn: 'root', factory: () => ({ urgent: 2, standard: 24 }) },
);
type Decision = 'actioned' | 'dismissed';

@Component({
  selector: 'app-admin-abuse-reports',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [DatePipe, DecimalPipe, FormsModule, RouterLink, TranslatePipe, LoadingSkeletonComponent, ActionMenuComponent, ToastComponent],
  templateUrl: './admin-abuse-reports.component.html',
  styleUrl: './admin-abuse-reports.component.scss',
})
export class AdminAbuseReportsComponent implements OnInit, OnDestroy {
  private readonly api = inject(AbuseReportService);
  private readonly permissions = inject(AdminPermissionState);
  private readonly toast = inject(ToastService);
  private readonly zone = inject(NgZone);
  readonly thresholds = inject(ABUSE_REVIEW_THRESHOLDS);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('reviewDialog');
  private readonly resolutionNote = viewChild<ElementRef<HTMLTextAreaElement>>('resolutionNote');
  readonly toastOutlet = Symbol('abuse-review');
  private releaseToastOutlet?: () => void;
  private listSub?: Subscription;
  private detailSub?: Subscription;
  private resolveSub?: Subscription;

  readonly statuses: AbuseStatus[] = ['open', 'actioned', 'dismissed'];
  readonly targets: AbuseTargetType[] = ['film', 'casting_call', 'actor'];
  readonly categories = ABUSE_CATEGORIES;
  readonly summaries = ['open', 'urgent', 'actioned', 'dismissed'] as const;
  readonly reports = signal<AdminAbuseReport[]>([]);
  readonly counts = signal<Partial<Record<AbuseStatus | 'urgent', number>>>({});
  readonly loading = signal(true);
  readonly hasLoadError = signal(false);
  readonly selected = signal<AdminAbuseReport | null>(null);
  readonly detail = signal<AdminAbuseReportDetail | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal(false);
  readonly busyId = signal<number | null>(null);
  readonly decision = signal<Decision | null>(null);
  readonly noteError = signal(false);
  readonly canDecide = computed(() => this.permissions.hasPermission(ADMIN_FULL));
  private readonly now = signal(Date.now());
  private ageTimer?: ReturnType<typeof setInterval>;

  note = '';
  search = '';
  targetType: AbuseTargetType | '' = '';
  category: AbuseCategory | '' = '';
  priority: AbusePriority | '' = '';
  fromDate = '';
  toDate = '';
  status: AbuseStatus = 'open';
  private filters: AbuseQueueFilters = {};
  readonly page = signal(1);
  readonly pageSize = 10;
  readonly total = signal(0);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize)));
  readonly showingFrom = computed(() => (this.page() - 1) * this.pageSize + 1);
  readonly showingTo = computed(() => Math.min(this.page() * this.pageSize, this.total()));

  constructor() {
    afterRenderEffect(() => this.resolutionNote()?.nativeElement.focus());
  }

  ngOnInit(): void {
    this.load();
    if (typeof window !== 'undefined') {
      this.ageTimer = this.zone.runOutsideAngular(() => setInterval(() => this.now.set(Date.now()), 60_000));
    }
  }

  load(): void {
    this.listSub?.unsubscribe();
    this.loading.set(true);
    this.hasLoadError.set(false);
    this.listSub = this.api.adminList({
      ...this.filters, status: this.status, page: this.page(), page_size: this.pageSize,
    }).subscribe({
      next: ({ results, counts, count, urgent_count }) => {
        this.reports.set(results);
        this.counts.set({ ...counts, urgent: urgent_count });
        this.total.set(count ?? results.length);
        if (this.page() > this.totalPages()) {
          this.page.set(this.totalPages());
          this.load();
          return;
        }
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.hasLoadError.set(true);
      },
    });
  }

  setStatus(status: AbuseStatus): void {
    this.status = status;
    this.page.set(1);
    this.load();
  }

  showSummary(summary: AbuseStatus | 'urgent'): void {
    this.search = this.targetType = this.category = this.fromDate = this.toDate = '';
    this.priority = summary === 'urgent' ? 'urgent' : '';
    this.filters = { priority: this.priority };
    this.setStatus(summary === 'urgent' ? 'open' : summary);
  }

  applyFilters(): void {
    if (this.fromDate && this.toDate && this.fromDate > this.toDate) return;
    this.filters = {
      search: this.search.trim(), target_type: this.targetType, category: this.category,
      priority: this.priority, from_date: this.fromDate, to_date: this.toDate,
    };
    this.page.set(1);
    this.load();
  }

  clearFilters(): void {
    this.search = this.targetType = this.category = this.priority = this.fromDate = this.toDate = '';
    this.applyFilters();
  }

  goToPage(page: number): void {
    if (this.loading() || page < 1 || page > this.totalPages()) return;
    this.page.set(page);
    this.load();
  }

  reportPriority(report: AdminAbuseReport): AbusePriority {
    return report.category === 'minor_safety' ? 'urgent' : 'standard';
  }

  overdue(report: AdminAbuseReport): boolean {
    return report.status === 'open' &&
      this.now() - Date.parse(report.created_at) >= this.thresholds[this.reportPriority(report)] * 3_600_000;
  }

  readonly rowActions: ActionMenuItem[] = [{ id: 'review', label: 'admin.abuse.reviewReport' }];

  openReview(report: AdminAbuseReport): void {
    this.selected.set(report);
    this.resetDecision();
    this.dialog().nativeElement.showModal();
    this.releaseToastOutlet = this.toast.useModalOutlet(this.toastOutlet);
    this.loadDetail();
  }

  loadDetail(): void {
    const report = this.selected();
    if (!report) return;
    this.detailSub?.unsubscribe();
    this.detail.set(null);
    this.detailLoading.set(true);
    this.detailError.set(false);
    this.detailSub = this.api.adminDetail(report.id).subscribe({
      next: detail => {
        this.detail.set(detail);
        this.detailLoading.set(false);
      },
      error: () => {
        this.detailLoading.set(false);
        this.detailError.set(true);
      },
    });
  }

  closeReview(event?: Event): void {
    event?.preventDefault();
    if (this.busyId() !== null) return;
    this.dialog().nativeElement.close();
    this.releaseToastOutlet?.();
    this.releaseToastOutlet = undefined;
    this.detailSub?.unsubscribe();
    this.selected.set(null);
    this.detail.set(null);
    this.resetDecision();
  }

  chooseDecision(decision: Decision): void {
    if (!this.canDecide() || this.busyId() !== null || this.detail()?.status !== 'open') return;
    this.resetDecision();
    this.decision.set(decision);
  }

  resetDecision(): void {
    this.note = '';
    this.noteError.set(false);
    this.decision.set(null);
  }

  confirmResolve(): void {
    const report = this.detail();
    const decision = this.decision();
    if (!this.canDecide() || !report || report.status !== 'open' || !decision || this.busyId() !== null) return;
    const note = this.note.trim();
    this.noteError.set(!note || note.length > 1000);
    if (this.noteError()) return;
    this.busyId.set(report.id);
    this.resolveSub = this.api.resolve(report.id, decision, note).subscribe({
      next: () => {
        this.busyId.set(null);
        this.closeReview();
        this.toast.success(decision === 'actioned' ? 'admin.abuse.moderation.resolved' : 'admin.abuse.moderation.dismissed');
        this.load();
      },
      error: (err: unknown) => {
        this.busyId.set(null);
        if (err instanceof HttpErrorResponse && err.status === 409) {
          this.resetDecision();
          this.toast.warning('admin.abuse.moderation.alreadyReviewed');
          this.loadDetail();
          this.load();
        } else {
          this.toast.error('admin.abuse.moderation.saveFailed');
        }
      },
    });
  }

  ngOnDestroy(): void {
    this.listSub?.unsubscribe();
    this.detailSub?.unsubscribe();
    this.resolveSub?.unsubscribe();
    this.releaseToastOutlet?.();
    clearInterval(this.ageTimer);
  }
}
