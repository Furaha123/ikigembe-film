import { TestBed } from '@angular/core/testing';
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
    const fixture = TestBed.createComponent(AdminWithdrawalsComponent);
    fixture.componentRef.setInput('embedded', true);
    fixture.detectChanges();
    const rows = fixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLElement>;
    expect(rows[0].querySelectorAll('button').length).toBe(3);
    expect(rows[1].querySelectorAll('button').length).toBe(1);
    expect(fixture.nativeElement.querySelector('app-admin-section-tabs')).toBeNull();
    expect(rows[0].textContent).toContain('payoutUi.requested');
  });

  it('waits for confirmation before approving and preserves the server status', () => {
    api.approveWithdrawal.and.returnValue(of({ status: 'Approved' } as never));
    const fixture = TestBed.createComponent(AdminWithdrawalsComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;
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
    fixture.componentInstance.openConfirm(1, 'reject');
    expect(api.rejectWithdrawal).not.toHaveBeenCalled();
    fixture.componentInstance.runAction();
    expect(fixture.componentInstance.withdrawals()[0].status).toBe('Rejected');
  });
});
