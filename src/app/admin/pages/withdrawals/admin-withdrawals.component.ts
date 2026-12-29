import { ToastService } from '../../../shared/services/toast.service';
import { AdminPermissionState } from '../../../core/access/admin-permission-state';
import { ADMIN_WITHDRAWAL_REVIEW, ADMIN_WITHDRAWAL_APPROVAL } from '../../../core/access/admin-access';
import { Component, inject, input, OnInit, OnDestroy, signal, computed, PLATFORM_ID } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminService } from '../../services/admin.service';
import { AdminSectionTabsComponent } from '../../shared/components/admin-section-tabs.component';
import { WithdrawalItem } from '../../models/admin.interface';
import { apiErrorMessage } from '../../../shared/utils/api-error';

import { ModalBackdropDirective } from '../../../shared/directives/modal-backdrop.directive';
// Processing = MoMo payout sent, awaiting PawaPay; Failed = payout refused (backend WithdrawalRequest.STATUS_CHOICES).
type StatusFilter = 'all' | 'Pending' | 'Approved' | 'Processing' | 'Completed' | 'Failed' | 'Rejected';

@Component({
  selector: 'app-admin-withdrawals',
  imports: [ModalBackdropDirective, CommonModule, TranslatePipe, AdminSectionTabsComponent],
  templateUrl: './admin-withdrawals.component.html',
  styleUrl: './admin-withdrawals.component.scss'
})
export class AdminWithdrawalsComponent implements OnInit, OnDestroy {
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AdminPermissionState);

  canAct(action: 'approve' | 'reject' | 'complete'): boolean {
    return this.auth.hasPermission(action === 'reject' ? ADMIN_WITHDRAWAL_REVIEW : ADMIN_WITHDRAWAL_APPROVAL);
  }

  readonly embedded = input(false);
  private readonly adminService = inject(AdminService);

  withdrawals = signal<WithdrawalItem[]>([]);
  isLoading = signal(true);
  actionId = signal<number | null>(null);
  activeFilter = signal<StatusFilter>('all');
  searchValue = signal('');
  appliedSearch = signal('');
  totalResults = signal(0);
  serverCounts = signal<Record<string, number> | null>(null);
  private request?: Subscription;
  private readonly platformId = inject(PLATFORM_ID);
  private pollTimer?: ReturnType<typeof setTimeout>;
  private destroyed = false;
  page = signal(1);
  totalPages = signal(1);
  detailItem = signal<WithdrawalItem | null>(null);
  confirmAction = signal<{ id: number; type: 'approve' | 'complete' | 'reject' } | null>(null);

  readonly filters: StatusFilter[] = ['all', 'Pending', 'Processing', 'Completed', 'Failed'];
  readonly historicalFilters: readonly StatusFilter[] = ['Approved', 'Rejected'];
  /** Outcome of the last action, announced in an aria-live region. */
  notice = signal<{ kind: 'success' | 'error'; text: string | null; key: string; params?: Record<string, unknown> } | null>(null);

  filtered = computed(() => {
    const f = this.activeFilter();
    return f === 'all'
      ? this.withdrawals()
      : this.withdrawals().filter(w => w.status === f);
  });

  counts = computed(() => {
    const all = this.withdrawals();
    const counts: Record<StatusFilter, number> = { all: all.length, Pending: 0, Approved: 0, Processing: 0, Completed: 0, Failed: 0, Rejected: 0 };
    if (this.serverCounts()) return { ...counts, ...this.serverCounts()! };
    for (const w of all) if (w.status in counts) counts[w.status as StatusFilter]++;
    return counts;
  });

  ngOnInit() {
    this.load();
  }

  ngOnDestroy() {
    this.destroyed = true;
    clearTimeout(this.pollTimer);
    this.request?.unsubscribe();
  }

  private scheduleRefresh() {
    if (this.destroyed || !isPlatformBrowser(this.platformId)) return;
    this.pollTimer = setTimeout(() => this.load(this.page(), true), 10000);
  }

  search() {
    this.appliedSearch.set(this.searchValue().trim());
    this.load(1);
  }

  clearSearch() {
    this.searchValue.set('');
    this.appliedSearch.set('');
    this.load(1);
  }

  setFilter(filter: StatusFilter) {
    this.activeFilter.set(filter);
    this.load(1);
  }

  load(page = this.page(), quiet = false) {
    clearTimeout(this.pollTimer);
    this.request?.unsubscribe();
    if (!quiet) this.isLoading.set(true);
    this.request = this.adminService.getWithdrawals(page, this.appliedSearch(), this.activeFilter() === 'all' ? '' : this.activeFilter()).subscribe({
      next: (res) => {
        this.withdrawals.set(res.results); this.page.set(page);
        this.totalResults.set(res.total_results); this.serverCounts.set(res.status_counts ?? null);
        this.totalPages.set(Math.max(1, res.total_pages ?? 1)); this.isLoading.set(false);
        const detail = this.detailItem();
        if (detail) this.detailItem.set(res.results.find(w => w.id === detail.id) ?? detail);
        this.scheduleRefresh();
      },
      error: (err: unknown) => {
        this.isLoading.set(false);
        this.notice.set({ kind: 'error', text: apiErrorMessage(err), key: 'admin.withdrawalsPage.loadFailed' });
        this.scheduleRefresh();
      },
    });
  }

  openDetail(item: WithdrawalItem) {
    this.detailItem.set(item);
  }

  closeDetail() {
    this.detailItem.set(null);
  }

  openConfirm(id: number, type: 'approve' | 'complete' | 'reject') {
    this.confirmAction.set({ id, type });
  }

  cancelConfirm() {
    this.confirmAction.set(null);
  }

  runAction() {
    if (this.actionId() !== null) return;
    const action = this.confirmAction();
    if (!action) return;

    this.actionId.set(action.id);
    this.confirmAction.set(null);
    this.notice.set(null);

    const call$ = action.type === 'approve'
      ? this.adminService.approveWithdrawal(action.id)
      : action.type === 'complete'
        ? this.adminService.completeWithdrawal(action.id)
        : this.adminService.rejectWithdrawal(action.id);

    const nextStatus = action.type === 'approve' ? 'Approved'
      : action.type === 'complete' ? 'Completed'
      : 'Rejected';

    call$.subscribe({
      next: (res) => {
        // The server decides the outcome: a MoMo payout comes back 'Processing', not 'Completed'.
        const status = (res as { status?: unknown } | null)?.status;
        const newStatus = typeof status === 'string' ? status : nextStatus;
        this.withdrawals.update(list =>
          list.map(w => w.id === action.id ? { ...w, status: newStatus } : w)
        );
        this.actionId.set(null);
        if (this.detailItem()?.id === action.id) {
          this.detailItem.update(d => d ? { ...d, status: newStatus } : d);
        }
        this.toast.success('admin.withdrawalsPage.updated', { id: action.id, status: newStatus });
        this.load();
      },
      error: (err: unknown) => {
        this.actionId.set(null);
        this.toast.error('admin.withdrawalsPage.actionFailed');
        // A failed payout can still change the record (the backend marks it Failed): re-read it.
        this.load();
      },
    });
  }

  /** MoMo "Mark paid" sends the money through PawaPay; Bank only records a manual transfer. */
  completeBodyKey(id: number): string {
    const w = this.withdrawals().find(x => x.id === id);
    return w?.payment_method === 'MoMo' ? 'admin.withdrawalsPage.completeBodyMomo' : 'admin.withdrawalsPage.completeBody';
  }

  statusKey(status: string): string {
    return Object.hasOwn(this.counts(), status) ? `admin.withdrawalsPage.status.${status}` : status;
  }

  getPaymentSummary(w: WithdrawalItem): string {
    if (w.payment_method === 'Bank') {
      return `${w.bank_name ?? ''} · ${w.account_number ?? ''}`;
    }
    if (w.payment_method === 'MoMo') {
      return `${w.momo_provider ?? ''} · ${w.momo_number ?? ''}`;
    }
    return '—';
  }
}
