import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { AdminPermissionState } from '../../../core/access/admin-permission-state';
import { ADMIN_WITHDRAWAL_APPROVAL, ADMIN_WITHDRAWAL_REVIEW } from '../../../core/access/admin-access';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AdminWithdrawalsComponent } from './admin-withdrawals.component';
import { AdminService } from '../../services/admin.service';
import { WithdrawalItem } from '../../models/admin.interface';

describe('AdminWithdrawalsComponent', () => {
  let api: jasmine.SpyObj<AdminService>;

  beforeEach(async () => {
    api = jasmine.createSpyObj('AdminService', ['getWithdrawals', 'approveWithdrawal', 'rejectWithdrawal', 'completeWithdrawal']);
    api.getWithdrawals.and.returnValue(of({ results: [
      { id: 1, producer_name: 'Jean', producer_email: 'jean@example.com', amount: 5000, status: 'Pending', payment_method: 'MoMo', momo_number: '250788123456', momo_provider: 'MTN', created_at: '2026-10-01' },
      { id: 2, producer_name: 'Anne', producer_email: 'anne@example.com', amount: 2000, status: 'Processing', payment_method: 'MoMo', created_at: '2026-10-01' },
    ] as WithdrawalItem[], total_results: 2, total_pages: 1 }));
    await TestBed.configureTestingModule({ imports: [AdminWithdrawalsComponent], providers: [
      provideRouter([]), provideTranslateService(), { provide: AdminService, useValue: api },
    ] }).compileComponents();
  });

  it('offers review actions only for pending requests', () => {
    TestBed.inject(AdminPermissionState).permissions.set([ADMIN_WITHDRAWAL_APPROVAL, ADMIN_WITHDRAWAL_REVIEW]);
    const fixture = TestBed.createComponent(AdminWithdrawalsComponent);
    fixture.componentRef.setInput('embedded', true);
    fixture.detectChanges();
    const rows = fixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLElement>;
    expect(rows[0].querySelectorAll('button').length).toBe(3);
    expect(rows[1].querySelectorAll('button').length).toBe(1);
    expect(fixture.nativeElement.querySelector('app-admin-section-tabs')).toBeNull();
    expect(rows[0].textContent).toContain('payoutUi.requested');
  });

  it('finds legacy Approved withdrawals through history and keeps the completion action gated', () => {
    const permissions = TestBed.inject(AdminPermissionState);
    permissions.permissions.set([ADMIN_WITHDRAWAL_REVIEW]);
    const fixture = TestBed.createComponent(AdminWithdrawalsComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const approved = { ...component.withdrawals()[0], status: 'Approved' };
    api.getWithdrawals.and.returnValue(of({ results: [approved], total_results: 1, total_pages: 1 }));
    const filters = fixture.nativeElement.querySelector('.withdrawal-history-filters') as HTMLDetailsElement;
    expect(component.filters).not.toContain('Approved');
    filters.open = true;
    filters.querySelector('button')!.click();
    fixture.detectChanges();
    expect(api.getWithdrawals).toHaveBeenCalledWith(1, '', 'Approved');
    expect(fixture.nativeElement.querySelector('tbody').textContent).toContain('admin.withdrawalsPage.status.Approved');
    expect(fixture.nativeElement.querySelector('tbody').textContent).not.toContain('admin.withdrawalsPage.markPaid');
    permissions.permissions.set([ADMIN_WITHDRAWAL_APPROVAL]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('tbody').textContent).toContain('admin.withdrawalsPage.markPaid');
  });

  it('waits for confirmation before approving and preserves the server status', () => {
    api.approveWithdrawal.and.returnValue(of({ status: 'Approved' } as never));
    const fixture = TestBed.createComponent(AdminWithdrawalsComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    api.getWithdrawals.and.returnValue(of({ results: [{ ...c.withdrawals()[0], status: 'Approved' }], total_results: 1, total_pages: 1 }));
    c.openConfirm(1, 'approve');
    expect(api.approveWithdrawal).not.toHaveBeenCalled();
    c.runAction();
    expect(api.approveWithdrawal).toHaveBeenCalledOnceWith(1);
    expect(c.withdrawals()[0].status).toBe('Approved');
  });

  it('rejects only after confirmation', () => {
    api.rejectWithdrawal.and.returnValue(of({ status: 'Rejected' } as never));
    const fixture = TestBed.createComponent(AdminWithdrawalsComponent);
    fixture.detectChanges();
    api.getWithdrawals.and.returnValue(of({ results: [{ ...fixture.componentInstance.withdrawals()[0], status: 'Rejected' }], total_results: 1, total_pages: 1 }));
    fixture.componentInstance.openConfirm(1, 'reject');
    expect(api.rejectWithdrawal).not.toHaveBeenCalled();
    fixture.componentInstance.runAction();
    expect(fixture.componentInstance.withdrawals()[0].status).toBe('Rejected');
  });

  it('searches across pages, resets pagination and keeps search when filtering status', () => {
    const fixture = TestBed.createComponent(AdminWithdrawalsComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.page.set(3);
    c.searchValue.set('  Jean  ');
    c.search();
    expect(api.getWithdrawals).toHaveBeenCalledWith(1, 'Jean', '');
    c.setFilter('Pending');
    expect(api.getWithdrawals).toHaveBeenCalledWith(1, 'Jean', 'Pending');
    c.load(2);
    expect(api.getWithdrawals).toHaveBeenCalledWith(2, 'Jean', 'Pending');
    c.clearSearch();
    expect(api.getWithdrawals).toHaveBeenCalledWith(1, '', 'Pending');
  });

  it('uses server counts rather than counting only the current page', () => {
    api.getWithdrawals.and.returnValue(of({ results: [], total_results: 25, total_pages: 2, status_counts: { all: 26, Pending: 25, Completed: 1 } }));
    const fixture = TestBed.createComponent(AdminWithdrawalsComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.counts()['Pending']).toBe(25);
    expect(fixture.componentInstance.counts()['all']).toBe(26);
    expect(fixture.componentInstance.totalResults()).toBe(25);
  });
  it('refreshes live statuses without replacing the table with a skeleton and stops on destroy', fakeAsync(() => {
    const fixture = TestBed.createComponent(AdminWithdrawalsComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.openDetail(c.withdrawals()[1]);
    api.getWithdrawals.and.returnValue(of({ results: [{ ...c.withdrawals()[1], status: 'Completed' }], total_results: 1, total_pages: 1 }));
    tick(10000);
    expect(api.getWithdrawals).toHaveBeenCalledTimes(2);
    expect(c.isLoading()).toBeFalse();
    expect(c.detailItem()?.status).toBe('Completed');
    fixture.destroy();
    tick(10000);
    expect(api.getWithdrawals).toHaveBeenCalledTimes(2);
  }));

});
