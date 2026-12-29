import { ToastService } from '../../../shared/services/toast.service';
import { Component, HostListener, inject, signal, computed, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { of, switchMap, timer } from 'rxjs';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AdminPermissionState } from '../../../core/access/admin-permission-state';
import { ADMIN_ASSIGN, ADMIN_CREATE } from '../../../core/access/admin-access';
import { AdminService, ViewerPaymentItem } from '../../services/admin.service';
import { AdminUserFilters, AdminUserRow, ViewerDetail } from '../../models/admin.interface';
import { AdminSectionTabsComponent } from '../../shared/components/admin-section-tabs.component';
import { CreateAdminDialogComponent } from './create-admin-dialog.component';

import { ModalBackdropDirective } from '../../../shared/directives/modal-backdrop.directive';
import { apiErrorMessage } from '../../../shared/utils/api-error';

const EMPTY_FILTERS: AdminUserFilters = { search: '', role: '', status: '', auth_method: '' };

@Component({
  selector: 'app-admin-users',
  imports: [ModalBackdropDirective, CommonModule, FormsModule, RouterLink, TranslatePipe, AdminSectionTabsComponent, CreateAdminDialogComponent],
  templateUrl: './admin-users.component.html',
  styleUrl: './admin-users.component.scss'
})
export class AdminUsersComponent {
  private readonly toast = inject(ToastService);
  private readonly adminService = inject(AdminService);
  private readonly translate = inject(TranslateService);

  users     = signal<AdminUserRow[]>([]);
  isLoading = signal(true);
  actionId  = signal<number | null>(null);
  filters = signal<AdminUserFilters>(EMPTY_FILTERS);
  hasFilters = computed(() => Object.values(this.filters()).some(Boolean));
  page = signal(1);
  pageSize = signal(10);
  count = signal<number | null>(null);
  totalPages = computed(() => Math.max(1, Math.ceil((this.count() ?? 0) / this.pageSize())));
  rangeStart = computed(() => this.count() ? (this.page() - 1) * this.pageSize() + 1 : 0);
  rangeEnd = computed(() => Math.min(this.page() * this.pageSize(), this.count() ?? 0));
  private readonly access = inject(AdminPermissionState);
  readonly canAssignAdmin = computed(() => this.access.hasPermission(ADMIN_ASSIGN));
  readonly canCreateAdmin = computed(() => this.access.hasPermission(ADMIN_CREATE));
  loadFailed = signal(false);
  exporting = signal(false);
  private refresh = signal(0);

  confirmSuspendId = signal<number | null>(null);
  confirmDeleteId  = signal<number | null>(null);
  deleteError = signal<string | null>(null);

  targetUserName = computed(() => {
    const id = this.confirmSuspendId() ?? this.confirmDeleteId();
    if (id === null) return '';
    const detail = this.detailUser();
    return (detail?.id === id ? detail.name : this.users().find(user => user.id === id)?.name) || '';
  });

  constructor() {
    let previousSearch = '';
    effect(onCleanup => {
      const filters = this.filters();
      const page = this.page();
      const pageSize = this.pageSize();
      this.refresh();
      this.isLoading.set(true);
      this.loadFailed.set(false);
      const searchChanged = filters.search !== previousSearch;
      previousSearch = filters.search;
      const subscription = (searchChanged ? timer(200) : of(0)).pipe(
        switchMap(() => this.adminService.getUsers(filters, page, pageSize)),
      ).subscribe({
        next: data => {
          this.users.set(data.results);
          this.count.set(data.count);
          this.isLoading.set(false);
        },
        error: err => {
          if (err.status === 404 && page > 1) {
            this.page.set(1);
            return;
          }
          this.users.set([]);
          this.count.set(null);
          this.loadFailed.set(true);
          this.isLoading.set(false);
        },
      });
      onCleanup(() => subscription.unsubscribe());
    });
  }

  setFilter<K extends keyof AdminUserFilters>(key: K, value: AdminUserFilters[K]) {
    this.filters.update(filters => ({ ...filters, [key]: value }));
    this.page.set(1);
    this.closeMenu();
  }

  clearFilters() {
    this.filters.set(EMPTY_FILTERS);
    this.page.set(1);
    this.closeMenu();
  }

  changePageSize(size: number) {
    this.pageSize.set(size);
    this.page.set(1);
  }

  reload() { this.refresh.update(value => value + 1); }

  adminCreated(user: AdminUserRow) {
    this.toast.success('admin.users.created', { name: user.name });
    this.reload();
  }

  exportToCSV() {
    this.exporting.set(true);
    this.adminService.exportUsers(this.filters()).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'users.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
        this.exporting.set(false);
      },
      error: () => {
        this.toast.error('admin.users.exportFailed');
        this.exporting.set(false);
      },
    });
  }

  // ── Kebab menu ─────────────────────────────────────────
  menuUser = signal<AdminUserRow | null>(null);
  menuPos  = signal<{ top: number; right: number }>({ top: 0, right: 0 });

  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  @HostListener('window:resize')
  onDocumentClick() { this.menuUser.set(null); }

  toggleMenu(user: AdminUserRow, event: Event) {
    event.stopPropagation();
    if (this.menuUser()?.id === user.id) { this.menuUser.set(null); return; }
    const btn  = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.menuPos.set({ top: btn.bottom + 6, right: window.innerWidth - btn.right });
    this.menuUser.set(user);
  }

  closeMenu() { this.menuUser.set(null); }

  // ── View Detail panel ──────────────────────────────────
  detailUser    = signal<ViewerDetail | null>(null);
  detailLoading = signal(false);

  openDetail(id: number) {
    this.closeMenu();
    this.detailUser.set(null);
    this.detailLoading.set(true);
    this.adminService.getViewerDetail(id).subscribe({
      next: (data) => { this.detailUser.set(data); this.detailLoading.set(false); },
      error: ()     => this.detailLoading.set(false),
    });
  }

  closeDetail() { this.detailUser.set(null); this.detailLoading.set(false); }

  getInitials(name: string): string {
    return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
  }

  // ── Suspend flow ───────────────────────────────────────
  openSuspendConfirm(id: number) { this.closeMenu(); this.confirmSuspendId.set(id); }
  cancelSuspend() { this.confirmSuspendId.set(null); }

  confirmSuspend() {
    const id = this.confirmSuspendId();
    if (id === null) return;
    this.actionId.set(id);
    this.adminService.suspendUser(id).subscribe({
      next: ({ is_active }) => {
        this.toast.success(is_active ? 'feedback.accountReactivated' : 'feedback.accountSuspended');
        this.reload();
        this.detailUser.update(user => user?.id === id ? { ...user, is_active } : user);
        this.actionId.set(null);
        this.confirmSuspendId.set(null);
      },
      error: err => {
        this.toast.error('admin.users.suspendFailed');
        this.actionId.set(null);
        this.confirmSuspendId.set(null);
      },
    });
  }

  // ── Delete flow ────────────────────────────────────────
  openDeleteConfirm(id: number) { this.closeMenu(); this.deleteError.set(null); this.confirmDeleteId.set(id); }
  cancelDelete() { this.confirmDeleteId.set(null); this.deleteError.set(null); }

  confirmDelete() {
    const id = this.confirmDeleteId();
    if (id === null) return;
    this.deleteError.set(null);
    this.actionId.set(id);
    this.adminService.deleteUser(id).subscribe({
      next: () => {
        this.toast.success('feedback.accountDeleted');
        if (this.detailUser()?.id === id) this.closeDetail();
        this.actionId.set(null);
        this.confirmDeleteId.set(null);
        this.reload();
      },
      error: (err) => {
        this.actionId.set(null);
        this.deleteError.set(apiErrorMessage(err) ?? this.translate.instant('admin.users.deleteFailed'));
      },
    });
  }

  // ── Payments panel ─────────────────────────────────────
  paymentsUserId  = signal<number | null>(null);
  payments        = signal<ViewerPaymentItem[]>([]);
  paymentsLoading = signal(false);

  openPayments(userId: number) {
    this.closeMenu();
    this.paymentsUserId.set(userId);
    this.payments.set([]);
    this.paymentsLoading.set(true);
    this.adminService.getViewerPayments(userId).subscribe({
      next: (data) => { this.payments.set(data); this.paymentsLoading.set(false); },
      error: ()     => this.paymentsLoading.set(false),
    });
  }

  closePayments() { this.paymentsUserId.set(null); }

  paymentStatusClass(status: string): string {
    const s = status.toLowerCase();
    if (s === 'completed') return 'status-ok';
    if (s === 'failed')    return 'status-fail';
    return 'status-pending';
  }
}
