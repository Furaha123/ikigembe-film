import { ToastService } from '../../../shared/services/toast.service';
import { AdminPermissionState } from '../../../core/access/admin-permission-state';
import { ADMIN_FULL } from '../../../core/access/admin-access';
import { ProviderFeeRulesComponent } from './provider-fee-rules.component';
import { Component, DestroyRef, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AdminSectionTabsComponent } from '../../shared/components/admin-section-tabs.component';
import { AdminFinanceService, AllocationParty, FinancePeriod, Statement } from '../../services/admin-finance.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { kigaliDateString } from '../../../shared/utils/local-date';
import { apiErrorMessage } from '../../../shared/utils/api-error';

const PARTIES: AllocationParty[] = ['tax', 'operations', 'producer', 'partner', 'platform'];

/**
 * Monthly revenue periods: preview the allocation while open, close once (then it never changes),
 * export allocations and show settlements recorded against the month's statements.
 */
@Component({
  selector: 'app-admin-finance',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslatePipe, AdminSectionTabsComponent, ProviderFeeRulesComponent],
  templateUrl: './admin-finance.component.html',
  styleUrls: ['../payments/admin-payments.component.scss', './admin-finance.component.scss'],
})
export class AdminFinanceComponent implements OnInit {
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AdminPermissionState);
  canMutate(): boolean { return this.auth.hasPermission(ADMIN_FULL); }
  private readonly api = inject(AdminFinanceService);
  private readonly translate = inject(TranslateService);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  private periodRequest?: Subscription;
  private statementRequest?: Subscription;

  readonly parties = PARTIES;
  periods = signal<FinancePeriod[]>([]);
  selected = signal<FinancePeriod | null>(null);
  statements = signal<Statement[]>([]);
  loading = signal(true);
  detailLoading = signal(false);
  error = signal<string | null>(null);
  busy = signal(false);
  confirmClose = signal(false);
  month = this.defaultMonth();

  /** Totals per party for the selected period (from its allocations or preview). */
  readonly partyTotals = computed(() => {
    const totals: Record<string, number> = {};
    for (const a of this.selected()?.allocations ?? []) totals[a.party] = (totals[a.party] ?? 0) + a.amount;
    return totals;
  });

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(() => this.loadPeriods());
  }

  loadPeriods(selectId?: number): void {
    this.loading.set(true);
    this.api.periods().subscribe({
      next: ({ results }) => {
        this.periods.set(results);
        this.loading.set(false);
        const fromLink = this.route.snapshot.queryParamMap.get('period');
        const target = selectId ?? (fromLink ? results.find(p => p.label === fromLink)?.id : results[0]?.id);
        if (fromLink && !target) {
          this.selected.set(null);
          this.error.set(this.translate.instant('admin.finance.periodUnavailable'));
        }
        if (target) this.select(target);
      },
      error: (err: unknown) => { this.loading.set(false); this.fail(err); },
    });
  }

  select(id: number): void {
    this.periodRequest?.unsubscribe();
    this.statementRequest?.unsubscribe();
    this.selected.set(null);
    this.statements.set([]);
    this.detailLoading.set(true);
    this.confirmClose.set(false);
    this.error.set(null);
    this.periodRequest = this.api.period(id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (p) => { this.selected.set(p); this.detailLoading.set(false); this.loadStatements(p); },
      error: (err: unknown) => { this.detailLoading.set(false); this.fail(err); },
    });
  }

  openMonth(): void {
    if (!/^\d{4}-\d{2}$/.test(this.month)) { this.error.set(this.translate.instant('admin.finance.monthFormat')); return; }
    this.api.openPeriod(this.month).subscribe({
      next: (p) => this.loadPeriods(p.id),
      error: (err: unknown) => this.fail(err),
    });
  }

  close(): void {
    const p = this.selected();
    if (!p || this.busy()) return;
    this.busy.set(true);
    this.api.close(p.id).subscribe({
      next: (closed) => {
        this.busy.set(false);
        this.confirmClose.set(false);
        this.toast.success('admin.finance.closed', { label: closed.label });
        this.loadPeriods(closed.id);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        const issues = (err as { error?: { issues?: string[] } })?.error?.issues;
        if (issues?.length) this.selected.update(s => s ? { ...s, issues } : s);
        this.fail(err);
      },
    });
  }

  downloadCsv(): void {
    const p = this.selected();
    if (!p || !isPlatformBrowser(this.platformId)) return;
    this.api.allocationsCsv(p.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `allocations-${p.label}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: (err: unknown) => this.fail(err),
    });
  }

  private loadStatements(p: FinancePeriod): void {
    if (p.status !== 'closed') { this.statements.set([]); return; }
    this.statementRequest = this.api.statements(p.label).pipe(takeUntilDestroyed(this.destroy)).subscribe({ next: ({ results }) => this.statements.set(results), error: () => this.statements.set([]) });
  }

  private fail(err: unknown): void {
    this.error.set(apiErrorMessage(err) ?? this.translate.instant('admin.payments.actionFailed'));
  }

  private defaultMonth(): string {
    const d = new Date(kigaliDateString());
    d.setUTCDate(0);
    return d.toISOString().slice(0, 7);
  }
}
