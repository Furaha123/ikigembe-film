import { AdminPermissionState } from '../../../core/access/admin-permission-state';
import { ADMIN_FINANCE_READ, ADMIN_FULL } from '../../../core/access/admin-access';
import { Component, DestroyRef, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormControl, FormsModule, Validators } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AdminInfoComponent } from '../../shared/components/admin-info.component';
import { ReportingTabsComponent } from '../reports/reporting-tabs.component';
import { kigaliDateString } from '../../../shared/utils/local-date';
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
  imports: [CommonModule, FormsModule, TranslatePipe, AdminInfoComponent, ReportingTabsComponent, MonthPickerComponent, AdminPlanBadgeComponent],
  templateUrl: './admin-monthly-reports.component.html',
  styleUrl: './admin-monthly-reports.component.scss',
})
export class AdminMonthlyReportsComponent implements OnInit {
  private readonly auth = inject(AdminPermissionState);
  canMutate(): boolean {
    return this.auth.hasPermission(ADMIN_FULL) && this.auth.hasPermission(ADMIN_FINANCE_READ);
  }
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
  filterMonth = '';
  activeFilterMonth = '';
  readonly historyFailed = signal(false);
  readonly detailFailed = signal(false);
  readonly requestedId = signal<number | undefined>(undefined);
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
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(params => {
      const report = Number(params.get('report'));
      const id = Number.isSafeInteger(report) && report > 0 ? report : undefined;
      if (id) this.select(id);
      this.load();
    });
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

  load(): void {
    this.historyRequest?.unsubscribe();
    if (!this.auth.hasPermission(ADMIN_FINANCE_READ)) { this.loading.set(false); return; }
    this.historyFailed.set(false);
    this.error.set(null);
    this.loading.set(true);
    this.historyRequest = this.api.reports(this.activeFilterMonth || undefined).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: ({ results }) => {
        this.history.set(results);
        this.loading.set(false);
        if (!this.requestedId() && results.length) this.select(results[0].id);
      },
      error: (err: unknown) => { this.loading.set(false); this.historyFailed.set(true); this.fail(err); },
    });
  }

  applyFilter(clear = false): void {
    if (clear) this.filterMonth = '';
    const month = this.filterMonth;
    if (month && !this.validMonth(month)) return;
    this.activeFilterMonth = month;
    this.load();
  }

  select(id: number, refresh = false): void {
    if (!this.auth.hasPermission(ADMIN_FINANCE_READ) || !Number.isSafeInteger(id) || id < 1) return;
    if (!refresh && (this.selected()?.id === id || (this.detailLoading() && this.requestedId() === id))) return;
    this.requestedId.set(id);
    this.detailRequest?.unsubscribe();
    this.detailFailed.set(false);
    this.detailLoading.set(true);
    this.error.set(null);
    this.selected.set(null);
    this.detailRequest = this.api.report(id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (r) => {
        this.selected.set(r);
        this.detailLoading.set(false);
      },
      error: (err: unknown) => { this.detailLoading.set(false); this.detailFailed.set(true); this.fail(err); },
    });
  }

  generate(regenerate = false, dialog?: HTMLDialogElement): void {
    if (!this.canMutate()) return;
    const month = regenerate ? this.selected()?.month : this.month;
    if (!month || !this.validMonth(month)) { this.error.set(this.translate.instant('admin.finance.monthFormat')); return; }
    if (this.generating()) return;
    const reason = this.reason.trim();
    if (regenerate) {
      if (!reason) return;
      if (this.regeneration?.month !== month || this.regeneration.reason !== reason) {
        this.regeneration = { month, reason, request_id: crypto.randomUUID() };
      }
    }
    const selectionAtSubmission = this.requestedId();
    this.generating.set(true);
    this.error.set(null);
    this.api.generateReport(month, regenerate ? this.regeneration : undefined).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (r) => {
        this.generating.set(false);
        this.regeneration = undefined;
        this.reason = '';
        dialog?.close();
        if (this.requestedId() === selectionAtSubmission) {
          this.detailRequest?.unsubscribe();
          this.detailLoading.set(false);
          this.detailFailed.set(false);
          this.requestedId.set(r.id);
          this.selected.set(r);
        }
        this.load();
        this.toast.success('admin.monthlyReports.reportReady');
      },
      error: (err: unknown) => { this.generating.set(false); this.fail(err); },
    });
  }

  saveRecipients(dialog?: HTMLDialogElement): void {
    if (!this.canMutate() || !this.recipientsReady() || this.savingRecipients()) return;
    const addresses = [...new Set(this.recipientText.split(/[\s,]+/).filter(Boolean))];
    if (addresses.some(address => Validators.email(new FormControl(address)) !== null)) {
      this.error.set(this.translate.instant('admin.monthlyReports.invalidRecipients'));
      return;
    }
    this.error.set(null);
    this.savingRecipients.set(true);
    this.api.saveReportRecipients(addresses)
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
    if (!this.canMutate() || !report || report.partial || this.resending()) return;
    if (this.resendRequest?.id !== report.id) {
      this.resendRequest = { id: report.id, key: crypto.randomUUID() };
    }
    this.resending.set(true);
    this.api.resendReport(report.id, this.resendRequest.key).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (updated) => {
        this.resending.set(false);
        this.resendRequest = undefined;
        if (this.selected()?.id === updated.id) this.selected.set(updated);
        const message = updated.newly_queued === undefined ? 'emailUpdated'
          : updated.newly_queued > 0 ? 'emailQueued' : 'emailAlreadyQueued';
        this.toast.success(this.translate.instant('admin.monthlyReports.' + message, { count: updated.newly_queued }));
      },
      error: (err: unknown) => { this.resending.set(false); this.fail(err); },
    });
  }

  download(format: 'csv' | 'pdf'): void {
    const r = this.selected();
    if (!this.auth.hasPermission(ADMIN_FINANCE_READ) || !r || !isPlatformBrowser(this.platformId) || this.downloading()) return;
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

  isInHistory(id: number): boolean { return this.history().some(report => report.id === id); }

  monthLabel(month: string): string {
    if (!this.validMonth(month)) return month;
    return new Intl.DateTimeFormat(this.translate.getCurrentLang() || 'en', {
      month: 'long', year: 'numeric', timeZone: 'UTC',
    }).format(new Date(month + '-01'));
  }

  private validMonth(month: string): boolean { return /^\d{4}-(0[1-9]|1[0-2])$/.test(month); }

  private defaultMonth(): string {
    const month = new Date(kigaliDateString().slice(0, 7) + '-01');
    month.setUTCMonth(month.getUTCMonth() - 1);
    return month.toISOString().slice(0, 7);
  }
}
