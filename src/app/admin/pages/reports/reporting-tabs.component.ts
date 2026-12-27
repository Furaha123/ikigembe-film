import { Component } from '@angular/core';
import { AdminSectionTab, AdminSectionTabsComponent } from '../../shared/components/admin-section-tabs.component';

@Component({
  selector: 'app-reporting-tabs',
  imports: [AdminSectionTabsComponent],
  template: '<app-admin-section-tabs [tabs]="tabs" ariaLabel="admin.nav.reports" />',
})
export class ReportingTabsComponent {
  readonly tabs: AdminSectionTab[] = [
    { labelKey: 'admin.reports.workspace.analytics', path: '/admin/reports', exact: true, ignoreQueryParams: true },
    { labelKey: 'admin.monthlyReports.tab', path: '/admin/reports/monthly', exact: true, ignoreQueryParams: true },
  ];
}
