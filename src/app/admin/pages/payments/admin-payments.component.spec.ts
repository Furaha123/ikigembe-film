import { ToastService } from '../../../shared/services/toast.service';
import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { convertToParamMap, provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { AdminPaymentsComponent, filtersFromParams } from './admin-payments.component';
import { PaymentDetailDrawerComponent } from './payment-detail-drawer.component';
import { AdminPaymentsService, LedgerPage, PaymentDetail, toParams } from '../../services/admin-payments.service';

const ROW = {
  id: 9, reference: 'dep-123456789', user: { id: 1, name: 'Aline', email: 'a@x.rw', phone_number: null, role: 'Viewer' },
  purpose: 'movie' as const, item: 'Film: Umurage', amount: 1000, currency: 'RWF', refunded_amount: 0,
  refund_state: 'none' as const, status: 'Completed' as const, failure_reason: null, gateway: 'pawapay',
  gateway_status: null, payer_phone: null, created_at: '2026-10-01T10:00:00Z', completed_at: null, unresolved: false,
};
const PAGE: LedgerPage = {
  page: 1, page_size: 5, total_results: 1, total_pages: 1,
  totals: { paid: 1000, refunded: 0, net: 1000, currency: 'RWF' }, results: [ROW],
};

describe('payments ledger filters', () => {
  it('reads only valid filters from the URL', () => {
    const f = filtersFromParams(convertToParamMap({ status: 'Completed', purpose: 'hack', page: '3', date_from: '2026-01-01', unresolved: '1' }));
    expect(f).toEqual(jasmine.objectContaining({ status: 'Completed', purpose: '', page: 3, date_from: '2026-01-01', unresolved: true }));
  });

  it('sends only real filters to the API', () => {
    const p = toParams({ q: '', status: 'Failed', unresolved: false, page: 2 });
    expect(p.keys()).toEqual(['status', 'page']);
  });
});

describe('AdminPaymentsComponent', () => {
  let fixture: ComponentFixture<AdminPaymentsComponent>;
  let api: jasmine.SpyObj<AdminPaymentsService>;

  beforeEach(() => {
    api = jasmine.createSpyObj<AdminPaymentsService>('AdminPaymentsService', ['ledger', 'exportCsv', 'detail']);
    api.ledger.and.returnValue(of(PAGE));
    TestBed.configureTestingModule({
      imports: [AdminPaymentsComponent],
      providers: [provideRouter([]), provideTranslateService(), { provide: AdminPaymentsService, useValue: api }],
    });
    TestBed.overrideComponent(AdminPaymentsComponent, { remove: { imports: [PaymentDetailDrawerComponent] } });
    fixture = TestBed.createComponent(AdminPaymentsComponent);
    fixture.detectChanges();
  });

  it('loads the first server page and shows the totals', () => {
    expect(api.ledger).toHaveBeenCalledWith(jasmine.objectContaining({ page: 1, page_size: 5 }));
    const text = (fixture.nativeElement as HTMLElement).textContent!;
    expect(text).toContain('Film: Umurage');
    expect(text).toContain('1,000');
  });

  it('navigates from a numbered button using the URL filters', async () => {
    const router = TestBed.inject(Router);
    await router.navigate([], { queryParams: { status: 'Completed', q: 'Umurage' } });
    api.ledger.and.returnValue(of({ ...PAGE, total_pages: 9, total_results: 45 }));
    fixture.componentInstance.load();
    fixture.detectChanges();
    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('app-admin-server-pager button');
    const final = Array.from(buttons).find(button => button.textContent?.trim() === '9');
    final!.click();
    await fixture.whenStable();
    expect(router.url).toContain('status=Completed');
    expect(router.url).toContain('q=Umurage');
    expect(router.url).toContain('page=9');
    expect(api.ledger).toHaveBeenCalledWith(jasmine.objectContaining({ page: 9, q: 'Umurage', page_size: 5 }));
  });

  it('renders the channel beside a separate demo indicator in the table', () => {
    api.ledger.and.returnValue(of({ ...PAGE, results: [
      ROW,
      { ...ROW, id: 10, gateway: 'dpo', payment_channel: 'card' },
      { ...ROW, id: 11, gateway: 'demo', payment_channel: 'momo', simulated: true },
    ] }));
    fixture.componentInstance.load();
    fixture.detectChanges();

    const badges = (fixture.nativeElement as HTMLElement).querySelectorAll('tbody app-payment-channel-badge');
    const labels = Array.from(badges, badge => Array.from(badge.querySelectorAll('span > span'), label => label.textContent?.trim()));
    expect(labels).toEqual([
      ['admin.payments.channel.momo'],
      ['admin.payments.channel.card'],
      ['admin.payments.channel.momo', 'admin.payments.channel.demo'],
    ]);
  });

  it('renders all four summaries from the latest filtered response', () => {
    const older = new Subject<LedgerPage>();
    const latest = new Subject<LedgerPage>();
    api.ledger.and.returnValues(older, latest);
    const component = fixture.componentInstance;
    component.load();
    component.filters = { q: 'Aline', date_from: '2026-10-01' };
    component.load();
    fixture.detectChanges();

    const cards = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.summary-card'));
    expect(cards()[0].textContent).not.toContain('1,000');
    expect(api.ledger).toHaveBeenCalledWith(jasmine.objectContaining({ q: 'Aline', date_from: '2026-10-01' }));

    latest.next({ ...PAGE, total_results: 55, totals: {
      paid: 194900, refunded: 0, net: 194900, currency: 'RWF',
      real: { paid: 7400, refunded: 0, net: 7400 },
      simulated: { paid: 187500, refunded: 0, net: 187500 },
      provider_fees: { actual: 0, estimated: 0, known_total: 0, unknown_payments: 3 },
    } });
    older.next(PAGE);
    fixture.detectChanges();

    expect(cards().map(card => card.querySelector('dd')?.textContent?.trim())).toEqual([
      'RWF 194,900', 'RWF 7,400', 'RWF 187,500', 'RWF 0',
    ]);
    expect(cards()[3].querySelector('.summary-line:last-child dd')?.textContent?.trim()).toBe('3');
  });
});

describe('PaymentDetailDrawerComponent', () => {
  let fixture: ComponentFixture<PaymentDetailDrawerComponent>;
  let api: jasmine.SpyObj<AdminPaymentsService>;
  const DETAIL: PaymentDetail = {
    ...ROW, benefit: { kind: 'film', id: 3, label: 'Umurage', state: 'access' }, refunds: [],
    refundable_amount: 1000, provider_refunds_supported: false, gateway_ref: null,
  };

  beforeEach(() => {
    api = jasmine.createSpyObj<AdminPaymentsService>('AdminPaymentsService', ['detail', 'requestRefund', 'recheck', 'completeRefund', 'failRefund']);
    api.detail.and.returnValue(of(DETAIL));
    api.requestRefund.and.returnValue(of({ id: 1, amount: 400, reason: 'x', method: 'manual', status: 'processing', reference: null, failure_reason: null, benefit_revoked: false, created_at: '', completed_at: null, requested_by: null }));
    TestBed.configureTestingModule({
      imports: [PaymentDetailDrawerComponent],
      providers: [provideTranslateService(), { provide: AdminPaymentsService, useValue: api }],
    });
    fixture = TestBed.createComponent(PaymentDetailDrawerComponent);
    fixture.componentRef.setInput('paymentId', 9);
    fixture.detectChanges();
  });

  it('defaults to a manual refund when the provider is not connected, and requires a reason', () => {
    const cmp = fixture.componentInstance;
    expect(cmp.refundMethod).toBe('manual');
    cmp.refundOpen.set(true);
    cmp.submitRefund();
    expect(api.requestRefund).not.toHaveBeenCalled();
    cmp.refundReason = 'Playback failed';
    cmp.refundAmount = 2000;
    cmp.submitRefund();
    expect(api.requestRefund).not.toHaveBeenCalled();      // above what is refundable
    cmp.refundAmount = 400;
    cmp.submitRefund();
    expect(api.requestRefund).toHaveBeenCalledOnceWith(9, { amount: 400, reason: 'Playback failed', method: 'manual' });
  });

  it('shows net after refunds alongside the method badge and groups payment details', () => {
    fixture.componentInstance.detail.set({
      ...DETAIL, refunded_amount: 400, gateway: 'dpo', payment_channel: 'card',
      benefit: { kind: 'actor_membership', id: 3, label: 'Actor membership', state: 'active', expires_at: '2026-12-31T10:00:00Z' },
    });
    fixture.detectChanges();

    const drawer = (fixture.nativeElement as HTMLElement).querySelector('dialog')!;
    expect(drawer.querySelector('header app-payment-channel-badge')?.textContent).toContain('admin.payments.channel.card');
    expect(drawer.querySelector('dl dd')?.textContent).toContain('RWF 1,000');
    expect(drawer.querySelector('dl div:last-child dd')?.textContent).toContain('RWF 600');
    expect(drawer.querySelector('[aria-labelledby="pd-customer"]')?.textContent).toContain('admin.payments.benefitExpires');
    expect(drawer.querySelector('[aria-labelledby="pd-provider"]')?.textContent).toContain('admin.fees.fee');
    expect(drawer.querySelector('[aria-labelledby="pd-refunds"]')?.textContent).toContain('admin.payments.noRefunds');
  });

  it('opens an opaque modal with a sticky header and keeps it open through the exit transition', fakeAsync(() => {
    const dialog = (fixture.nativeElement as HTMLElement).querySelector('dialog')!;
    const panel = dialog.querySelector<HTMLElement>('.drawer')!;
    const close = dialog.querySelector<HTMLButtonElement>('header button')!;
    const closed = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closed);

    expect(dialog.matches(':modal')).toBeTrue();
    expect(getComputedStyle(panel).backgroundColor).toBe('rgb(17, 17, 20)');
    expect(getComputedStyle(dialog.querySelector('header')!).position).toBe('sticky');
    panel.click();
    expect(fixture.componentInstance.closing()).toBeFalse();

    close.click();
    fixture.detectChanges();
    expect(dialog.open).toBeTrue();
    expect(panel.inert).toBeTrue();
    expect(closed).not.toHaveBeenCalled();
    panel.dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'transform' }));
    tick(350);
    expect(dialog.open).toBeFalse();
    expect(closed).toHaveBeenCalledTimes(1);
  }));

  it('styles the financial summary at wide and narrow drawer widths', () => {
    fixture.componentInstance.detail.set({
      ...DETAIL, amount: 123456789, reference: 'reference-'.repeat(16),
      user: { ...DETAIL.user, email: 'longcustomername'.repeat(8) + '@example.com' },
    });
    fixture.detectChanges();
    const panel = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.drawer')!;
    const summary = panel.querySelector<HTMLElement>('.payment-summary')!;
    const columns = () => getComputedStyle(summary).gridTemplateColumns.split(' ').length;
    panel.style.width = '560px';
    expect(getComputedStyle(summary).display).toBe('grid');
    expect(columns()).toBe(3);
    panel.style.width = '320px';
    expect(columns()).toBe(1);
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
  });

  for (const [label, dismiss] of [
    ['backdrop', (dialog: HTMLDialogElement) => dialog.click()],
    ['Escape', (dialog: HTMLDialogElement) => dialog.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, cancelable: true,
    }))],
  ] as const) {
    it(`dismisses with ${label}`, fakeAsync(() => {
      const dialog = (fixture.nativeElement as HTMLElement).querySelector('dialog')!;
      dismiss(dialog);
      expect(fixture.componentInstance.closing()).toBeTrue();
      tick(350);
      expect(dialog.open).toBeFalse();
    }));
  }

  it('shows a toast in the drawer after copying the reference', fakeAsync(() => {
    const write = spyOn(navigator.clipboard, 'writeText').and.resolveTo();
    const copy = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.drawer-body button')!;
    copy.click();
    flushMicrotasks();
    fixture.detectChanges();
    expect(write).toHaveBeenCalledOnceWith(DETAIL.reference);
    expect(copy.textContent?.trim()).toBe('admin.payments.copyReference');
    expect(TestBed.inject(ToastService).activeOutlet()).toBe(fixture.componentInstance.toastOutlet);
    expect(fixture.nativeElement.querySelector('.toast__message')?.textContent.trim()).toBe('admin.payments.referenceCopied');
    tick(4200);
  }));
});
