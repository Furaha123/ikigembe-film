import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ProducerCastingComponent } from './producer-casting.component';
import { CastingService } from '../../services/casting.service';
import { CastingCall } from '../../../shared/models/marketplace.interface';
import { ToastService } from '../../../shared/services/toast.service';

const future = new Date(Date.now() + 7 * 864e5).toISOString();
const call = (over: Partial<CastingCall>): CastingCall => ({
  id: 1, title: 'Umwanzuro series', description: 'Drama shooting in Kigali.', status: 'published', payment_status: 'Completed', deadline_at: future,
  published_at: '2026-10-01T10:00:00Z', roles: ['Lead'], poster_url: null, review_note: '', removal_reason: '',
  ...over,
} as CastingCall);

describe('ProducerCastingComponent compact cards', () => {
  let casting: jasmine.SpyObj<CastingService>;
  let fixture: ComponentFixture<ProducerCastingComponent>;
  const render = (calls: CastingCall[], included = false) => {
    casting = jasmine.createSpyObj<CastingService>('CastingService', ['getMyCalls', 'submitCall', 'getQuote', 'publishWithPlan', 'closeCall', 'deleteCall']);
    casting.getMyCalls.and.returnValue(of(calls));
    casting.getQuote.and.returnValue(of({ amount: 5000, currency: 'RWF', access_days: null, included }));
    TestBed.configureTestingModule({
      imports: [ProducerCastingComponent],
      providers: [provideRouter([]), provideTranslateService(), { provide: CastingService, useValue: casting }],
    });
    fixture = TestBed.createComponent(ProducerCastingComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('keeps the poster box without a poster and shows a published call with its actions', () => {
    const el = render([call({ applicant_count: 0 })]);
    const card = el.querySelector('article.casting-card')!;
    expect(card.querySelector('.casting-card__poster')).not.toBeNull();
    expect(card.querySelector('.mk-badge')?.classList).toContain('mk-badge--ok');
    expect(card.querySelector('.cm-name')?.textContent).toContain('CS-0001');
    expect(card.querySelector('a[href="/producer/applications?call=1"]')).not.toBeNull();
    expect(card.querySelector('.casting-card__dates')?.textContent).toContain('0');
    expect(card.querySelector('.cm-notice')).toBeNull();
    expect(card.querySelector('.casting-card__dates time')).not.toBeNull();
    expect(card.querySelectorAll('.casting-card__actions button[aria-haspopup="menu"]').length).toBe(1);
    expect(card.querySelectorAll('[role="menuitem"]').length).toBe(2);
    expect(card.querySelector('.cm-actions')).toBeNull();
  });

  it('puts a removal reason in a red callout and leaves no actions', () => {
    const el = render([call({ status: 'removed', removal_reason: 'incomplete', poster_url: 'https://cdn.example/p.jpg' })]);
    const card = el.querySelector('article.casting-card')!;
    expect(card.querySelector('.casting-card__poster img')).not.toBeNull();
    const callout = card.querySelector('.cm-notice')!;
    expect(callout.classList).toContain('cm-notice--danger');
    expect(callout.textContent).toContain('incomplete');
    expect(card.querySelectorAll('[role="menuitem"]:not(:disabled)').length).toBe(0);
  });

  it('publishes a paid draft without a second payment', () => {
    const paid = call({ status: 'draft', published_at: null });
    const el = render([paid]);
    const callout = el.querySelector('.cm-notice')!;
    expect(callout.classList).not.toContain('cm-notice--danger');
    expect(callout.textContent).toContain('marketplace.publication.paidText');

    casting.submitCall.and.returnValue(of({ ...paid, status: 'published' }));
    el.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
    const publish = [...el.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
      .find(b => b.textContent?.includes('marketplace.postCasting.publishPaid'))!;
    publish.click();
    expect(casting.submitCall).toHaveBeenCalledOnceWith(1);
    expect(TestBed.inject(ToastService).notifications()).toEqual([
      jasmine.objectContaining({ tone: 'success', message: 'marketplace.producerCasting.publishedNotice' }),
    ]);
  });
  it('publishes a draft with no payment when the Full plan covers casting calls', () => {
    const draft = call({ status: 'draft', payment_status: null, published_at: null });
    const el = render([draft], true);
    casting.publishWithPlan.and.returnValue(of({ ...draft, status: 'published' }));
    el.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
    const publish = [...el.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
      .find(b => b.textContent?.includes('marketplace.postCasting.publishIncluded'))!;
    publish.click();
    expect(casting.publishWithPlan).toHaveBeenCalledOnceWith(1);
    expect(TestBed.inject(ToastService).notifications()).toEqual([
      jasmine.objectContaining({ tone: 'success', message: 'marketplace.producerCasting.publishedNotice' }),
    ]);
  });

  it('requires confirmation before ending a published casting', () => {
    const published = call({});
    const el = render([published]);
    casting.closeCall.and.returnValue(of({ ...published, status: 'closed' }));
    fixture.componentInstance.runRowAction(published, { id: 'close', event: new Event('click') });
    fixture.detectChanges();
    expect(el.querySelector<HTMLDialogElement>('dialog')!.open).toBeTrue();
    expect(casting.closeCall).not.toHaveBeenCalled();
    fixture.componentInstance.confirmRowAction();
    expect(casting.closeCall).toHaveBeenCalledOnceWith(1);
  });

  it('offers deletion only for unpaid drafts and removes one after confirmation', () => {
    const draft = call({ status: 'draft', payment_status: null, published_at: null });
    const el = render([draft]);
    casting.deleteCall.and.returnValue(of(undefined));
    expect(fixture.componentInstance.rowActions(call({})).some(a => a.id === 'delete')).toBeFalse();
    expect(fixture.componentInstance.rowActions(call({ status: 'draft', published_at: null })).some(a => a.id === 'delete')).toBeFalse();
    fixture.componentInstance.runRowAction(draft, { id: 'delete', event: new Event('click') });
    fixture.detectChanges();
    expect(el.querySelector<HTMLDialogElement>('dialog')!.open).toBeTrue();
    expect(casting.deleteCall).not.toHaveBeenCalled();
    fixture.componentInstance.confirmRowAction();
    expect(casting.deleteCall).toHaveBeenCalledOnceWith(1);
    expect(fixture.componentInstance.calls()).toEqual([]);
  });
});
