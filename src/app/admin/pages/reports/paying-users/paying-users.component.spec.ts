import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AdminService } from '../../../services/admin.service';
import { ReportSpreadsheet } from '../report-spreadsheet';
import { PayingUsersComponent } from './paying-users.component';

describe('Paying users report', () => {
  it('uses the effective backend page and exports only that page with its actual user count', async () => {
    const api = {
      getPayingUsers: jasmine.createSpy().and.returnValue(of({
        page: 2, total_pages: 2, total_paying_users: 21,
        results: [{
          id: 1, name: '=Example', email: 'viewer@example.test', phone_number: null,
          payments: [{ movie_title: 'Film', amount: 750, status: 'Completed', paid_at: '2026-08-01T10:00:00+02:00' }],
        }],
      })),
    };
    TestBed.configureTestingModule({ providers: [
      provideTranslateService(), { provide: AdminService, useValue: api },
    ] });
    const fixture = TestBed.createComponent(PayingUsersComponent);
    const component = fixture.componentInstance;
    component.page.set(5);
    component.dateFrom.set('2026-08-01');
    component.dateTo.set('2026-08-31');
    component.load();
    expect(api.getPayingUsers).toHaveBeenCalledOnceWith(5, '2026-08-01', '2026-08-31', 5);
    expect(component.page()).toBe(2);
    expect(component.totalUsers()).toBe(21);
    const spreadsheet = spyOn(ReportSpreadsheet.prototype, 'write').and.resolveTo();
    await component.export();
    const [rows, , , filename] = spreadsheet.calls.mostRecent().args;
    expect(rows).toContain(['2026-08-01', '2026-08-31', 'Africa/Kigali']);
    expect(rows).toContain(['admin.reports.workspace.currentPage', 2]);
    expect(rows.at(-1)?.slice(0, 5)).toEqual(['=Example', 'viewer@example.test', '', 'Film', 750]);
    expect(filename).toBe('paying_users_2026-08-01_2026-08-31.xlsx');
  });
});
