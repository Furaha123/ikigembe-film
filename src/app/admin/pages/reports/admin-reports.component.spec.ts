import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { ADMIN_ASSIGN, ADMIN_FINANCE_READ, ADMIN_FULL, ADMIN_WITHDRAWAL_APPROVAL, ADMIN_WITHDRAWAL_REVIEW, canOpenAdminRoute } from '../../../core/access/admin-access';
import { AdminPermissionState } from '../../../core/access/admin-permission-state';
import { AdminService } from '../../services/admin.service';
import { AdminReportsComponent } from './admin-reports.component';

describe('Admin reporting access', () => {
  const reports = '/admin/reports';
  const monthly = '/admin/reports/monthly';

  it('requires effective read for monthly and permits analytics with either reporting grant', () => {
    for (const action of [ADMIN_WITHDRAWAL_REVIEW, ADMIN_WITHDRAWAL_APPROVAL]) {
      expect(canOpenAdminRoute(reports, [ADMIN_FINANCE_READ, action])).toBeTrue();
      expect(canOpenAdminRoute(monthly, [ADMIN_FINANCE_READ, action])).toBeTrue();
      expect(canOpenAdminRoute(reports, [action])).toBeFalse();
    }
    expect(canOpenAdminRoute(reports, [ADMIN_FULL])).toBeTrue();
    expect(canOpenAdminRoute(monthly, [ADMIN_FULL])).toBeFalse();
    expect(canOpenAdminRoute(monthly, [ADMIN_FULL, ADMIN_FINANCE_READ])).toBeTrue();
    expect(canOpenAdminRoute(reports, [ADMIN_ASSIGN])).toBeFalse();
    expect(canOpenAdminRoute(reports, [])).toBeFalse();
  });

  it('skips unauthorized children, validates live links, and reacts to grant revocation', () => {
    const query = new BehaviorSubject(convertToParamMap({ report: 'paying' }));
    const api = jasmine.createSpyObj('AdminService', ['getRevenueTrend', 'getTopMovies', 'getUserGrowth', 'getPayingUsers']);
    api.getRevenueTrend.and.returnValue(of({ trend: [] }));
    api.getTopMovies.and.returnValue(of({ results: [] }));
    api.getUserGrowth.and.returnValue(of({ trend: [] }));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideTranslateService(),
        { provide: ActivatedRoute, useValue: { queryParamMap: query } },
        { provide: AdminService, useValue: api }],
    });
    const state = TestBed.inject(AdminPermissionState);
    state.permissions.set([ADMIN_FINANCE_READ, ADMIN_WITHDRAWAL_REVIEW]);
    const fixture = TestBed.createComponent(AdminReportsComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.active()?.key).toBe('revenue');
    expect(api.getPayingUsers).not.toHaveBeenCalled();
    expect(api.getRevenueTrend).toHaveBeenCalledTimes(1);
    query.next(convertToParamMap({ report: 'movies' }));
    fixture.detectChanges();
    expect(api.getTopMovies).toHaveBeenCalledTimes(1);
    state.permissions.set([ADMIN_FULL]);
    fixture.detectChanges();
    expect(fixture.componentInstance.active()?.key).toBe('users');
    expect(api.getTopMovies).toHaveBeenCalledTimes(1);
    state.permissions.set([ADMIN_ASSIGN]);
    fixture.detectChanges();
    expect(fixture.componentInstance.active()).toBeUndefined();
  });

  it('ignores replaced range responses and gates export on successful current data', () => {
    const oldResponse = new Subject<{ results: [] }>();
    const currentResponse = new Subject<{ results: [] }>();
    const api = { getTopMovies: jasmine.createSpy().and.returnValues(oldResponse, currentResponse) };
    const query = new BehaviorSubject(convertToParamMap({ report: 'movies' }));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideTranslateService(),
        { provide: ActivatedRoute, useValue: { queryParamMap: query } },
        { provide: AdminService, useValue: api }],
    });
    TestBed.inject(AdminPermissionState).permissions.set([ADMIN_FINANCE_READ]);
    const fixture = TestBed.createComponent(AdminReportsComponent);
    fixture.detectChanges();
    fixture.componentInstance.setRange('7D');
    fixture.detectChanges();
    expect(oldResponse.observed).toBeFalse();
    expect(fixture.componentInstance.exportReport()?.canExport()).toBeFalse();
    currentResponse.error(new Error('Failed'));
    fixture.detectChanges();
    expect(fixture.componentInstance.exportReport()?.canExport()).toBeFalse();
    expect(fixture.nativeElement.querySelector('.section-error')).toBeTruthy();
  });
});
