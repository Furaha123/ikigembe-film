import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AdminPayoutsComponent } from './admin-payouts.component';
import { AdminService } from '../../services/admin.service';
import { AdminFinanceService } from '../../services/admin-finance.service';

describe('AdminPayoutsComponent', () => {
  it('loads only withdrawals without calling the monthly payout queue', async () => {
    const withdrawals = jasmine.createSpyObj('AdminService', ['getWithdrawals']);
    withdrawals.getWithdrawals.and.returnValue(of({ results: [], total_results: 0, total_pages: 1 }));
    const finance = jasmine.createSpyObj('AdminFinanceService', ['payouts']);
    await TestBed.configureTestingModule({
      imports: [AdminPayoutsComponent],
      providers: [provideRouter([]), provideTranslateService(),
        { provide: AdminService, useValue: withdrawals },
        { provide: AdminFinanceService, useValue: finance }],
    }).compileComponents();
    const fixture = TestBed.createComponent(AdminPayoutsComponent);
    fixture.detectChanges();
    expect(withdrawals.getWithdrawals).toHaveBeenCalledOnceWith(1, '', '');
    expect(finance.payouts).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('app-admin-withdrawals')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.queue-switch')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('app-admin-section-tabs').length).toBe(1);
    fixture.destroy();
  });
});
