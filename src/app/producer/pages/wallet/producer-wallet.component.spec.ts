import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { provideTranslateService } from '@ngx-translate/core';
import { ProducerWalletComponent } from './producer-wallet.component';
import { PayoutAccount, ProducerPayouts, ProducerService, ProducerWallet, ProducerWithdrawal } from '../../services/producer.service';

const WALLET: ProducerWallet = {
  gross_revenue: 10000, platform_commission: 3000, total_earnings: 7000, wallet_balance: 7000,
  pending_withdrawals: 0, total_withdrawn: 0, producer_share_percentage: 70,
};

const ACCOUNT: PayoutAccount = {
  method: 'mobile_money', account_holder_name: 'Jean P', country: 'RW', mobile_number: '+250788123456',
  mobile_network: 'MTN', bank_name: '', account_number: '', swift_code: '',
};

const TRANSFER: ProducerWithdrawal = {
  id: 52, amount: 7000, status: 'Processing', payment_method: 'MoMo', bank_name: null, account_number: null,
  account_holder_name: 'Jean P', momo_number: '+250788123456', momo_provider: 'MTN',
  created_at: '2026-11-01T10:00:00Z', processed_at: null,
};

function payouts(overrides: Partial<ProducerPayouts> = {}): ProducerPayouts {
  return {
    schedule: { day: 5, minimum: 5000, next_date: '2026-11-05' }, account: null, carried_over: 0,
    results: [{
      id: 1, period: '2026-09', months: ['2026-08', '2026-09'], earned: 7700, withdrawal_offset: 0, amount: 7700,
      status: 'paid', provider: 'manual', reference: 'BK-77', failure_reason: null,
      sent_at: null, paid_at: '2026-10-06T10:00:00+02:00', created_at: '2026-10-05T00:10:00+02:00',
    }],
    ...overrides,
  };
}

describe('ProducerWalletComponent', () => {
  let fixture: ComponentFixture<ProducerWalletComponent>;
  let api: jasmine.SpyObj<ProducerService>;

  beforeEach(async () => {
    api = jasmine.createSpyObj('ProducerService', ['getWallet', 'getPayouts', 'savePayoutAccount', 'withdraw', 'getWithdrawal']);
    api.getWallet.and.returnValue(of(WALLET));
    api.getWithdrawal.and.returnValue(of(TRANSFER));
    await TestBed.configureTestingModule({
      imports: [ProducerWalletComponent],
      providers: [provideRouter([]), provideTranslateService(), { provide: ProducerService, useValue: api }],
    }).compileComponents();
  });

  function create() {
    fixture = TestBed.createComponent(ProducerWalletComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('rejects amounts above the available balance without calling the API', () => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    create();
    fixture.componentInstance.amount.setValue(7001);
    fixture.componentInstance.withdraw();
    expect(api.withdraw).not.toHaveBeenCalled();
  });

  it('reuses the request identifier after an uncertain network response', () => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    api.withdraw.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    create();
    const c = fixture.componentInstance;
    c.amount.setValue(5000);
    c.withdraw();
    c.withdraw();
    expect(api.withdraw.calls.count()).toBe(2);
    expect(api.withdraw.calls.argsFor(0)).toEqual(api.withdraw.calls.argsFor(1));
  });

  it('does not allow automatic bank withdrawals', () => {
    api.getPayouts.and.returnValue(of(payouts({ account: { ...ACCOUNT, method: 'bank' } })));
    create();
    fixture.componentInstance.withdraw();
    expect(api.withdraw).not.toHaveBeenCalled();
  });

  it('asks for payout details when none are saved and lists the payouts', () => {
    api.getPayouts.and.returnValue(of(payouts()));
    const el = create();
    expect(fixture.componentInstance.editing()).toBeTrue();
    expect(el.querySelector('#pw-momo-number')).toBeTruthy();
    expect(el.textContent).toContain('2026-08, 2026-09');
    expect(el.textContent).toContain('BK-77');
  });

  it('shows saved details masked, not as a form', () => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    const el = create();
    expect(el.querySelector('#pw-momo-number')).toBeNull();
    expect(el.textContent).toContain('MTN · …3456');
    expect(el.textContent).not.toContain('+250788123456');
  });

  it('opens a destination confirmation modal without submitting a transfer', () => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    const el = create();
    fixture.componentInstance.openWithdrawal();
    fixture.detectChanges();
    const dialog = el.querySelector('dialog')!;
    expect(dialog.open).toBeTrue();
    expect(dialog.textContent).toContain('Jean P');
    expect(dialog.textContent).toContain('MTN · …3456');
    expect(fixture.componentInstance.amount.value).toBe(7000);
    expect(api.withdraw).not.toHaveBeenCalled();
    fixture.componentInstance.closeWithdrawal();
    expect(dialog.open).toBeFalse();
  });

  it('lets producers select and save a bank in Brazil with a SWIFT code', () => {
    api.getPayouts.and.returnValue(of(payouts()));
    create();
    const c = fixture.componentInstance;
    const select = fixture.nativeElement.querySelector('#pw-country') as HTMLSelectElement;
    expect(select.querySelector('option[value="BR"]')).toBeNull();
    c.setMethod('bank');
    fixture.detectChanges();
    expect(select.options.length).toBe(249);
    expect(select.options[0].value).toBe('RW');
    select.value = 'BR';
    select.dispatchEvent(new Event('change'));
    c.form.patchValue({ account_holder_name: 'Jean P', bank_name: 'Banco do Brasil', account_number: '12345678' });
    c.save();
    expect(api.savePayoutAccount).not.toHaveBeenCalled();
    expect(c.apiError()).toBe('wallet.payouts.form.incomplete');

    api.savePayoutAccount.and.returnValue(of({ ...ACCOUNT, method: 'bank', country: 'BR', bank_name: 'Banco do Brasil',
      account_number: '12345678', swift_code: 'BRASBRRJ', mobile_number: '', mobile_network: '' }));
    c.form.patchValue({ swift_code: 'BRASBRRJ' });
    c.save();
    expect(api.savePayoutAccount).toHaveBeenCalledWith(jasmine.objectContaining({ method: 'bank', country: 'BR', swift_code: 'BRASBRRJ' }));
    expect(c.editing()).toBeFalse();
    c.edit();
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('#pw-country') as HTMLSelectElement).value).toBe('BR');
  });

  it('keeps the modal open with a processing receipt and refreshes the available balance', () => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    api.withdraw.and.returnValue(of(TRANSFER));
    const el = create();
    const c = fixture.componentInstance;
    c.openWithdrawal(); fixture.detectChanges();
    api.getWallet.and.returnValue(of({ ...WALLET, wallet_balance: 0, pending_withdrawals: 7000 }));
    el.querySelector<HTMLButtonElement>('dialog button[type="submit"]')!.click(); fixture.detectChanges();
    expect(api.withdraw).toHaveBeenCalledOnceWith(7000, jasmine.any(String));
    expect(el.querySelector('dialog')!.open).toBeTrue();
    expect(el.querySelector('.withdrawal-result')?.textContent).toContain('payoutUi.transferProcessing');
    expect(el.querySelector('.withdrawal-receipt')?.textContent).toContain('7,000');
    expect(el.querySelector('.withdrawal-receipt')?.textContent).toContain('MTN · …3456');
    expect(el.querySelector('.withdrawal-receipt')?.textContent).toContain('#52');
    expect(el.querySelector('dialog form')).toBeNull();
    expect(c.wallet()?.wallet_balance).toBe(0);
    c.withdraw();
    expect(api.withdraw).toHaveBeenCalledTimes(1);
    c.closeWithdrawal();
  });

  it('prevents duplicate sends and closing while the transfer is being queued', () => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    const pending = new Subject<ProducerWithdrawal>();
    api.withdraw.and.returnValue(pending);
    const el = create();
    const c = fixture.componentInstance;
    c.openWithdrawal();
    c.withdraw(); c.withdraw();
    const cancel = new Event('cancel', { cancelable: true });
    c.closeWithdrawal(cancel);
    expect(api.withdraw).toHaveBeenCalledTimes(1);
    expect(cancel.defaultPrevented).toBeTrue();
    expect(el.querySelector('dialog')!.open).toBeTrue();
    pending.next(TRANSFER); pending.complete();
    c.closeWithdrawal();
    expect(el.querySelector('dialog')!.open).toBeFalse();
  });

  it('shows a rejected transfer as a failure rather than a successful payout', () => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    api.withdraw.and.returnValue(of({ ...TRANSFER, status: 'Failed' }));
    const el = create();
    const c = fixture.componentInstance;
    c.openWithdrawal(); c.withdraw(); fixture.detectChanges();
    expect(el.querySelector('.withdrawal-result[role="alert"]')?.textContent).toContain('payoutUi.transferFailed');
    expect(c.withdrawalMessage()).toBe('wallet.withdraw.failed');
    c.closeWithdrawal();
  });

  it('polls the accepted transfer by ID and stops on completion', fakeAsync(() => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    api.withdraw.and.returnValue(of({ ...TRANSFER, status: 'pending' }));
    api.getWithdrawal.and.returnValue(of({ ...TRANSFER, status: 'Completed' }));
    const el = create();
    const c = fixture.componentInstance;
    c.openWithdrawal(); c.withdraw(); fixture.detectChanges();
    expect(el.querySelector('.withdrawal-processing-spinner')).not.toBeNull();
    expect(api.getWithdrawal).not.toHaveBeenCalled();
    tick(3000); fixture.detectChanges();
    expect(api.getWithdrawal).toHaveBeenCalledOnceWith(TRANSFER.id);
    expect(c.withdrawalState()).toBe('completed');
    expect(c.withdrawalMessage()).toBe('wallet.withdraw.completed');
    expect(el.querySelector('.withdrawal-processing-spinner')).toBeNull();
    expect(el.querySelector('.withdrawal-result')?.textContent).toContain('payoutUi.transferCompleted');
    tick(30000);
    expect(api.getWithdrawal).toHaveBeenCalledTimes(1);
    expect(api.withdraw).toHaveBeenCalledTimes(1);
    c.closeWithdrawal();
  }));

  it('transitions a confirmed failure to an alert and support action', fakeAsync(() => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    api.withdraw.and.returnValue(of(TRANSFER));
    api.getWithdrawal.and.returnValue(of({ ...TRANSFER, status: 'Failed' }));
    const el = create();
    const c = fixture.componentInstance;
    c.openWithdrawal(); c.withdraw(); tick(3000); fixture.detectChanges();
    expect(c.withdrawalState()).toBe('failed');
    expect(el.querySelector('.withdrawal-result[role="alert"]')).not.toBeNull();
    expect(el.querySelector('dialog a[href="/contact"]')).not.toBeNull();
    expect(el.querySelector('.withdrawal-processing-spinner')).toBeNull();
    c.withdraw();
    expect(api.withdraw).toHaveBeenCalledTimes(1);
    c.closeWithdrawal();
  }));

  it('ends active polling after 30 seconds and links to history without retrying the payout', fakeAsync(() => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    api.withdraw.and.returnValue(of(TRANSFER));
    const el = create();
    const c = fixture.componentInstance;
    c.openWithdrawal(); c.withdraw(); tick(30000); fixture.detectChanges();
    expect(c.withdrawalTracking()).toBe('delayed');
    expect(c.withdrawalMessage()).toBe('payoutUi.stillProcessing');
    expect(el.querySelector('.withdrawal-processing-spinner')).toBeNull();
    expect(el.querySelector('dialog a[href="/producer/settings?tab=billing"]')).not.toBeNull();
    const checks = api.getWithdrawal.calls.count();
    expect(checks).toBeGreaterThan(0);
    tick(30000);
    expect(api.getWithdrawal.calls.count()).toBe(checks);
    expect(api.withdraw).toHaveBeenCalledTimes(1);
    c.closeWithdrawal();
    expect(el.querySelector('dialog')!.open).toBeFalse();
  }));

  it('recovers from a failed status lookup without marking the transfer failed', fakeAsync(() => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    api.withdraw.and.returnValue(of(TRANSFER));
    api.getWithdrawal.and.returnValues(throwError(() => new HttpErrorResponse({ status: 0 })), of({ ...TRANSFER, status: 'Completed' }));
    create();
    const c = fixture.componentInstance;
    c.openWithdrawal(); c.withdraw(); tick(3000);
    expect(c.withdrawalState()).toBe('processing');
    expect(c.withdrawalTracking()).toBe('polling');
    tick(3000);
    expect(c.withdrawalState()).toBe('completed');
    c.closeWithdrawal();
  }));

  it('shows an honest fallback when status checks remain unavailable', fakeAsync(() => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    api.withdraw.and.returnValue(of(TRANSFER));
    api.getWithdrawal.and.returnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    create();
    const c = fixture.componentInstance;
    c.openWithdrawal(); c.withdraw(); tick(30000);
    expect(c.withdrawalState()).toBe('processing');
    expect(c.withdrawalMessage()).toBe('payoutUi.statusUnavailable');
    c.closeWithdrawal();
  }));

  it('does not overlap slow lookups and cancels in-flight checks on close', fakeAsync(() => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    api.withdraw.and.returnValue(of(TRANSFER));
    const pending = new Subject<ProducerWithdrawal | null>();
    api.getWithdrawal.and.returnValue(pending);
    create();
    const c = fixture.componentInstance;
    c.openWithdrawal(); c.withdraw(); tick(6000);
    expect(api.getWithdrawal).toHaveBeenCalledTimes(1);
    expect(pending.observed).toBeTrue();
    c.closeWithdrawal();
    expect(pending.observed).toBeFalse();
    pending.next({ ...TRANSFER, status: 'Completed' }); tick(30000);
    expect(c.withdrawalState()).toBe('processing');
    expect(api.getWithdrawal).toHaveBeenCalledTimes(1);
  }));

  it('stops status checks when the component is destroyed', fakeAsync(() => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    api.withdraw.and.returnValue(of(TRANSFER));
    create();
    const c = fixture.componentInstance;
    c.openWithdrawal(); c.withdraw(); tick(3000);
    expect(api.getWithdrawal).toHaveBeenCalledTimes(1);
    fixture.destroy(); tick(30000);
    expect(api.getWithdrawal).toHaveBeenCalledTimes(1);
  }));

  it('unlocks an uncertain submission timeout and retains its safe retry identifier', fakeAsync(() => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    api.withdraw.and.returnValue(new Subject<ProducerWithdrawal>());
    create();
    const c = fixture.componentInstance;
    c.openWithdrawal(); c.withdraw(); tick(30000);
    expect(c.withdrawing()).toBeFalse();
    expect(c.withdrawalError()).toBeTruthy();
    expect(api.getWithdrawal).not.toHaveBeenCalled();
    api.withdraw.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    c.withdraw();
    expect(api.withdraw.calls.argsFor(1)).toEqual(api.withdraw.calls.argsFor(0));
    c.closeWithdrawal();
  }));

  it('shows the field error the API returns', () => {
    api.getPayouts.and.returnValue(of(payouts()));
    api.savePayoutAccount.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { mobile_number: ['Enter the mobile money number with its country code.'] },
    })));
    create();
    const c = fixture.componentInstance;
    c.form.patchValue({ account_holder_name: 'Jean P', mobile_number: '12345', mobile_network: 'MTN' });
    c.save();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('country code');
  });
  it('opens the instant withdrawal dialog directly from the dashboard widget', () => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    fixture = TestBed.createComponent(ProducerWalletComponent);
    fixture.componentRef.setInput('mode', 'dashboard');
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    spyOn(dialog, 'showModal');
    expect(fixture.nativeElement.querySelector('.payout-destination')).toBeNull();
    expect(fixture.nativeElement.querySelector('.balance-amount').textContent).toContain('7,000');
    fixture.nativeElement.querySelector('.balance-actions button').click();
    expect(dialog.showModal).toHaveBeenCalled();
    expect(fixture.componentInstance.amount.value).toBe(7000);
  });

  it('keeps payout setup and history in billing without displaying the active balance card', () => {
    api.getPayouts.and.returnValue(of(payouts({ account: ACCOUNT })));
    fixture = TestBed.createComponent(ProducerWalletComponent);
    fixture.componentRef.setInput('mode', 'billing');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.balance-hero')).toBeNull();
    expect(fixture.nativeElement.querySelector('.payout-destination')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.payout-table').textContent).toContain('BK-77');
  });

});
