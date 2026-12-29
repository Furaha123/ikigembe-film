import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { ADMIN_FINANCE_READ, ADMIN_FULL } from '../../../core/access/admin-access';
import { AdminPermissionState } from '../../../core/access/admin-permission-state';
import { kigaliDateString } from '../../../shared/utils/local-date';
import { ReportingTabsComponent } from './reporting-tabs.component';
import { REPORT_PRESETS, ReportPreset, resolveReportDates, validReportDates } from './report-dates';
import { RevenueTrendComponent }      from './revenue-trend/revenue-trend.component';
import { TopMoviesComponent }         from './top-movies/top-movies.component';
import { UserGrowthComponent }        from './user-growth/user-growth.component';
import { WithdrawalSummaryComponent } from './withdrawal-summary/withdrawal-summary.component';
import { PayingUsersComponent }       from './paying-users/paying-users.component';
import { TrafficAnalyticsComponent }  from './traffic-analytics/traffic-analytics.component';
import { AdPerformanceComponent } from './ad-performance/ad-performance.component';

const REPORT_GROUPS = [
  { key: 'financial', permission: ADMIN_FINANCE_READ, reports: [
    { key: 'revenue', label: 'admin.reports.list.revenue.label' },
    { key: 'movies', label: 'admin.reports.list.movies.label' },
    { key: 'withdrawals', label: 'admin.reports.workspace.withdrawals' },
  ] },
  { key: 'audience', permission: ADMIN_FULL, reports: [
    { key: 'users', label: 'admin.reports.list.users.label' },
    { key: 'traffic', label: 'admin.traffic.title' },
    { key: 'paying', label: 'admin.reports.list.paying.label' },
  ] },
  { key: 'advertising', permission: ADMIN_FULL, reports: [
    { key: 'ads', label: 'admin.reports.workspace.campaigns' },
  ] },
] as const;

@Component({
  selector: 'app-admin-reports',
  imports: [
    RevenueTrendComponent, TopMoviesComponent, UserGrowthComponent, WithdrawalSummaryComponent,
    PayingUsersComponent, TrafficAnalyticsComponent, AdPerformanceComponent, ReportingTabsComponent,
    TranslatePipe, RouterLink,
  ],
  templateUrl: './admin-reports.component.html',
  styleUrl: './admin-reports.component.scss',
})
export class AdminReportsComponent {
  private readonly auth = inject(AdminPermissionState);
  private readonly route = inject(ActivatedRoute);
  private readonly requested = toSignal(this.route.queryParamMap.pipe(map(params => params.get('report'))));
  readonly groups = computed(() => REPORT_GROUPS.filter(group => this.auth.hasPermission(group.permission)));
  readonly active = computed(() => {
    const reports = this.groups().flatMap(group => [...group.reports]);
    return reports.find(report => report.key === this.requested()) ?? reports[0];
  });
  readonly sharedFilters = computed(() => !['traffic', 'ads'].includes(this.active()?.key ?? ''));
  readonly sidebarOpen = signal(true);
  readonly showChart = signal(true);
  readonly presets = REPORT_PRESETS;
  readonly selectedRange = signal<ReportPreset | 'custom'>('1Y');
  readonly applied = signal(resolveReportDates('1Y'));
  readonly draft = signal(this.applied());
  readonly today = kigaliDateString;
  readonly validDraft = computed(() => validReportDates(this.draft(), this.active()?.key === 'revenue' ? 36_601 : Infinity));

  private readonly revenue = viewChild(RevenueTrendComponent);
  private readonly movies = viewChild(TopMoviesComponent);
  private readonly growth = viewChild(UserGrowthComponent);
  private readonly withdrawals = viewChild(WithdrawalSummaryComponent);
  private readonly paying = viewChild(PayingUsersComponent);
  readonly exportReport = computed(() => {
    switch (this.active()?.key) {
      case 'revenue': return this.revenue();
      case 'movies': return this.movies();
      case 'users': return this.growth();
      case 'withdrawals': return this.withdrawals();
      case 'paying': return this.paying();
      default: return undefined;
    }
  });

  setRange(preset: ReportPreset): void {
    this.selectedRange.set(preset);
    this.apply(resolveReportDates(preset));
  }

  editDate(key: 'start' | 'end', value: string): void {
    this.draft.update(range => ({ ...range, [key]: value }));
  }

  applyCustom(): void {
    if (!this.validDraft()) return;
    this.selectedRange.set('custom');
    this.apply(this.draft());
  }

  private apply(range: ReturnType<typeof resolveReportDates>): void {
    this.draft.set(range);
    const current = this.applied();
    if (current.start !== range.start || current.end !== range.end) this.applied.set(range);
  }
}
