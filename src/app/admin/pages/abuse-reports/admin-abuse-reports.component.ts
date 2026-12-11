import { ToastService } from '../../../shared/services/toast.service';
import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, inject, signal, computed, viewChild, ElementRef, afterRenderEffect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  AbuseReportService, AbuseStatus, AbuseTargetType, AdminAbuseReport,
} from '../../../core/services/abuse-report.service';
import { Subscription } from 'rxjs';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { ActionMenuComponent, ActionMenuItem } from '../../../shared/components/action-menu/action-menu.component';

/**
 * Abuse report queue. Resolving records the decision (audit-logged, reporter told); any action on the
 * content itself is taken from the linked moderation page — reports never remove anything automatically.
 */
@Component({
  selector: 'app-admin-abuse-reports',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslatePipe, LoadingSkeletonComponent, ActionMenuComponent],
  templateUrl: './admin-abuse-reports.component.html',
  styleUrls: ['../payments/admin-payments.component.scss', './admin-abuse-reports.component.scss'],
})
export class AdminAbuseReportsComponent implements OnInit, OnDestroy {
  private readonly toast = inject(ToastService);
  private readonly api = inject(AbuseReportService);
  private readonly translate = inject(TranslateService);

  private readonly resolutionNote = viewChild<ElementRef<HTMLTextAreaElement>>('resolutionNote');

  constructor() {
    afterRenderEffect(() => this.resolutionNote()?.nativeElement.focus());
  }

  readonly statuses: AbuseStatus[] = ['open', 'actioned', 'dismissed'];
  readonly targets: AbuseTargetType[] = ['film', 'casting_call', 'actor'];
  reports = signal<AdminAbuseReport[]>([]);
  counts = signal<Partial<Record<AbuseStatus, number>>>({});
  loading = signal(true);
  readonly hasLoadError = signal(false);
  error = signal<string | null>(null);
  busyId = signal<number | null>(null);
  resolving = signal<{ id: number; status: 'actioned' | 'dismissed' } | null>(null);
  expandedId = signal<number | null>(null);
  note = '';
  readonly page = signal(1);
  readonly pageSize = 10;
  readonly total = signal(0);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize)));
  private listSub?: Subscription;
  private resolveSub?: Subscription;
  status: AbuseStatus = 'open';
  targetType: AbuseTargetType | '' = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.listSub?.unsubscribe();
    this.loading.set(true);
    this.hasLoadError.set(false);
    this.error.set(null);
    this.listSub = this.api.adminList({ status: this.status, target_type: this.targetType, page: this.page(), page_size: this.pageSize }).subscribe({
      next: ({ results, counts, count }) => {
        this.reports.set(results);
        this.counts.set(counts);
        this.total.set(count ?? results.length);
        if (this.page() > this.totalPages()) {
          this.page.set(this.totalPages());
          this.load();
          return;
        }
        this.loading.set(false);
      },
      error: (err: unknown) => { this.loading.set(false); this.hasLoadError.set(true); this.fail(err); },
    });
  }

  setStatus(s: AbuseStatus): void {
    if (this.busyId() !== null || this.status === s) return;
    this.status = s;
    this.filterChanged();
  }

  filterChanged(): void {
    this.page.set(1);
    this.resolving.set(null);
    this.expandedId.set(null);
    this.load();
  }

  goToPage(page: number): void {
    if (this.loading() || this.busyId() !== null || page < 1 || page > this.totalPages()) return;
    this.page.set(page);
    this.resolving.set(null);
    this.expandedId.set(null);
    this.load();
  }

  toggleReview(id: number): void {
    if (this.busyId() !== null) return;
    this.resolving.set(null);
    this.expandedId.set(this.expandedId() === id ? null : id);
  }

  rowActions(report: AdminAbuseReport): ActionMenuItem[] {
    const items: ActionMenuItem[] = [
      { id: 'review', label: this.expandedId() === report.id ? 'admin.abuse.hideReview' : 'admin.abuse.reviewReport' },
    ];
    if (report.status === 'open') {
      items.push(
        { id: 'actioned', label: 'admin.abuse.markActioned' },
        { id: 'dismissed', label: 'admin.abuse.dismiss' },
      );
    }
    return items.map(item => ({ ...item, disabled: this.busyId() !== null }));
  }

  runRowAction(report: AdminAbuseReport, action: { id: string; event: Event }): void {
    if (!this.rowActions(report).some(item => item.id === action.id && !item.disabled)) return;
    if (action.id === 'review') this.toggleReview(report.id);
    else if (action.id === 'actioned' || action.id === 'dismissed') this.startResolve(report.id, action.id);
  }

  startResolve(id: number, status: 'actioned' | 'dismissed'): void {
    if (this.busyId() !== null) return;
    this.note = '';
    this.expandedId.set(id);
    this.error.set(null);
    this.resolving.set({ id, status });
  }

  confirmResolve(): void {
    const r = this.resolving();
    if (!r || this.busyId()) return;
    if (r.status === 'actioned' && !this.note.trim()) {
      this.error.set(this.translate.instant('admin.abuse.noteRequired'));
      return;
    }
    this.busyId.set(r.id);
    this.resolveSub = this.api.resolve(r.id, r.status, this.note.trim()).subscribe({
      next: () => {
        this.busyId.set(null);
        this.resolving.set(null);
        this.toast.success('admin.abuse.resolved');
        this.load();
      },
      error: () => { this.busyId.set(null); this.toast.error('marketplace.errors.actionFailed'); },
    });
  }

  resizeNote(event: Event): void {
    const textarea = event.target as HTMLTextAreaElement;
    textarea.style.height = 'auto';
    textarea.style.height = textarea.scrollHeight + 'px';
  }

  ngOnDestroy(): void {
    this.listSub?.unsubscribe();
    this.resolveSub?.unsubscribe();
  }

  private fail(err: unknown): void {
    this.error.set(apiErrorMessage(err) ?? this.translate.instant('admin.payments.actionFailed'));
  }
}
