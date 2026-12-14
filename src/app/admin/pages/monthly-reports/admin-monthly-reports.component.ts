import { AdminPermissionState } from '../../../core/access/admin-permission-state';
import { ADMIN_FULL } from '../../../core/access/admin-access';
import { Component, DestroyRef, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AdminInfoComponent } from '../../shared/components/admin-info.component';
import { AdminSectionTabsComponent } from '../../shared/components/admin-section-tabs.component';
import { AdminFinanceService, MonthlyReport, MonthlyReportData, MonthlyReportSummary } from '../../services/admin-finance.service';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { MonthPickerComponent } from '../../../shared/components/month-picker/month-picker.component';
import { AdminPlanBadgeComponent } from '../../shared/components/plan-badge.component';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { ToastService } from '../../../shared/services/toast.service';

/**
 * Monthly reports: frozen snapshots (revenue and refunds from the ledger, views, users, films,
 * actor uploads, producer services) with CSV and PDF downloads. Last month is generated automatically.
 */
@Component({
  selector: 'app-admin-monthly-reports',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe, AdminInfoComponent, AdminSectionTabsComponent, MonthPickerComponent, AdminPlanBadgeComponent],
  templateUrl: './admin-monthly-reports.component.html',
  styleUrl: './admin-monthly-reports.component.scss',
})
export class AdminMonthlyReportsComponent implements OnInit {
  private readonly auth = inject(AdminPermissionState);
  canMutate(): boolean { return this.auth.hasPermission(ADMIN_FULL); }
  private readonly api = inject(AdminFinanceService);
  private readonly translate = inject(TranslateService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  private readonly toast = inject(ToastService);
  private historyRequest?: Subscription;
  private detailRequest?: Subscription;
  private regeneration?: { month: string; reason: string; request_id: string };
  private resendRequest?: { id: number; key: string };

  history = signal<MonthlyReportSummary[]>([]);
  selected = signal<MonthlyReport | null>(null);
  loading = signal(true);
  detailLoading = signal(false);
  generating = signal(false);
  downloading = signal<'csv' | 'pdf' | null>(null);
  error = signal<string | null>(null);
  month = this.defaultMonth();
  filterMonth = this.month;
  activeFilterMonth = '';
  reason = '';
  recipientText = '';
  recipientsReady = signal(false);
  savingRecipients = signal(false);
  resending = signal(false);

  readonly plans = ['actor', 'producer_full', 'producer_view'] as const;
  readonly revenueSources = ['real', 'simulated'] as const;

  readonly accountingKeys = [
    'membership_net', 'advertising', 'expenses', 'chargebacks', 'net_after_recorded_charges',
    'producer_earnings', 'platform_commission', 'payouts', 'simulated_payouts', 'outstanding', 'allocation_difference',
    'unbooked_payments', 'unbooked_refunds', 'unrecorded_fee_payments', 'prior_sale_refunds',
    'deferred_ledger_delta', 'deferred_fee_delta',
  ] as const;

  ngOnInit(): void {
    const report = Number(this.route.snapshot.queryParamMap.get('report'));
    this.load(Number.isSafeInteger(report) && report > 0 ? report : undefined);
    if (this.canMutate()) {
      this.api.reportRecipients().pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: ({ addresses }) => {
          this.recipientText = addresses.join('\n');
          this.recipientsReady.set(true);
        },
        error: (err: unknown) => this.fail(err),
      });
    }
  }

  load(selectId?: number): void {
    this.historyRequest?.unsubscribe();
    this.detailRequest?.unsubscribe();
    this.detailLoading.set(false);
    this.error.set(null);
    this.loading.set(true);
    this.historyRequest = this.api.reports(this.activeFilterMonth || undefined).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: ({ results }) => {
        this.history.set(results);
        this.loading.set(false);
        const target = selectId ?? results[0]?.id;
        if (target) this.select(target);
        else this.selected.set(null);
      },
      error: (err: unknown) => { this.loading.set(false); this.fail(err); },
    });
  }

  applyFilter(clear = false): void {
    this.activeFilterMonth = clear ? '' : this.filterMonth;
    this.load();
  }

  select(id: number, refresh = false): void {
    this.detailRequest?.unsubscribe();
    if (!refresh && this.selected()?.id === id) return;
    this.detailLoading.set(true);
    this.error.set(null);
    this.selected.set(null);
    this.detailRequest = this.api.report(id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (r) => {
        this.selected.set(r);
        this.detailLoading.set(false);
        if (!this.history().some(report => report.id === r.id)) {
          this.history.update(history => [r, ...history]);
        }
      },
      error: (err: unknown) => { this.detailLoading.set(false); this.fail(err); },
    });
  }

  generate(regenerate = false, dialog?: HTMLDialogElement): void {
    const month = regenerate ? this.selected()?.month : this.month;
    if (!month || !/^\d{4}-\d{2}$/.test(month)) { this.error.set(this.translate.instant('admin.finance.monthFormat')); return; }
    if (this.generating()) return;
    const reason = this.reason.trim();
    if (regenerate) {
      if (!reason) return;
      if (this.regeneration?.month !== month || this.regeneration.reason !== reason) {
        this.regeneration = { month, reason, request_id: crypto.randomUUID() };
      }
    }
    this.generating.set(true);
    this.error.set(null);
    this.api.generateReport(month, regenerate ? this.regeneration : undefined).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (r) => {
        this.generating.set(false);
        this.regeneration = undefined;
        this.reason = '';
        dialog?.close();
        if (this.activeFilterMonth) this.activeFilterMonth = this.filterMonth = r.month;
        this.selected.set(r);
        this.load(r.id);
        this.toast.success('admin.monthlyReports.reportReady');
      },
      error: (err: unknown) => { this.generating.set(false); this.fail(err); },
    });
  }

  saveRecipients(dialog?: HTMLDialogElement): void {
    if (!this.recipientsReady() || this.savingRecipients()) return;
    this.savingRecipients.set(true);
    this.api.saveReportRecipients(this.recipientText.split(/[\s,]+/).filter(Boolean))
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: ({ addresses }) => {
          this.savingRecipients.set(false);
          this.recipientText = addresses.join('\n');
          dialog?.close();
          this.toast.success('admin.monthlyReports.recipientsSaved');
        },
        error: (err: unknown) => { this.savingRecipients.set(false); this.fail(err); },
      });
  }

  resend(): void {
    const report = this.selected();
    if (!report || report.partial || this.resending()) return;
    if (this.resendRequest?.id !== report.id) {
      this.resendRequest = { id: report.id, key: crypto.randomUUID() };
    }
    this.resending.set(true);
    this.api.resendReport(report.id, this.resendRequest.key).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (updated) => {
        this.resending.set(false);
        this.resendRequest = undefined;
        if (this.selected()?.id === updated.id) this.selected.set(updated);
        this.toast.success('admin.monthlyReports.emailUpdated');
      },
      error: (err: unknown) => { this.resending.set(false); this.fail(err); },
    });
  }

  download(format: 'csv' | 'pdf'): void {
    const r = this.selected();
    if (!r || !isPlatformBrowser(this.platformId) || this.downloading()) return;
    this.downloading.set(format);
    this.api.reportFile(r.id, format).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (blob) => {
        this.downloading.set(null);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `ikigembe-report-${r.month}-v${r.version}.${format}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
      },
      error: (err: unknown) => { this.downloading.set(null); this.fail(err); },
    });
  }

  accountRows(users: MonthlyReportData['users']) {
    const roles = new Set([...Object.keys(users.total_by_role), ...Object.keys(users.new_by_role)]);
    return Array.from(roles, role => ({
      role,
      newUsers: users.new_by_role[role] ?? 0,
      totalUsers: users.total_by_role[role] ?? 0,
    }));
  }

  private fail(err: unknown): void {
    const message = apiErrorMessage(err) ?? this.translate.instant('admin.payments.actionFailed');
    this.error.set(message);
    this.toast.error(message);
  }

  private defaultMonth(): string {
    const current = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kigali', year: 'numeric', month: '2-digit' })
      .formatToParts(new Date());
    const year = Number(current.find(part => part.type === 'year')?.value);
    const month = Number(current.find(part => part.type === 'month')?.value);
    return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
  }
}
