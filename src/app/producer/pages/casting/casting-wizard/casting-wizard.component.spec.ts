import { ToastService } from '../../../../shared/services/toast.service';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { CastingWizardComponent, toLocalInput } from './casting-wizard.component';
import { CastingService } from '../../../services/casting.service';
import { AuthService, UserProfile } from '../../../../core/services/auth.service';
import { PaymentModalComponent } from '../../../../shared/components/payment-modal/payment-modal.component';
import { CastingCall, ServicePurchase } from '../../../../shared/models/marketplace.interface';
import { DraftStoreService } from '../../../../shared/services/draft-store.service';

@Component({ selector: 'app-payment-modal', template: '' })
class PaymentModalStubComponent {
  @Input() service: ServicePurchase | null = null;
  @Output() paid = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();
}

const DEADLINE = toLocalInput(new Date(Date.now() + 7 * 86400000).toISOString());
const saved = (over: Partial<CastingCall> = {}): CastingCall => ({
  id: 42, producer_id: 1, producer_name: 'Eric', studio_name: 'Studio', title: 'Inzira', description: 'Drama',
  roles: ['Lead'], deadline_at: new Date(DEADLINE).toISOString(), status: 'draft', published_at: null,
  payment_status: null, created_at: '', updated_at: '', ...over,
});

describe('CastingWizardComponent (post casting)', () => {
  let fixture: ComponentFixture<CastingWizardComponent>;
  let casting: jasmine.SpyObj<CastingService>;
  let routeId: string | null;

  const el = () => fixture.nativeElement as HTMLElement;
  const cmp = () => fixture.componentInstance;
  const modal = () => fixture.debugElement.query(d => d.componentInstance instanceof PaymentModalStubComponent)?.componentInstance as PaymentModalStubComponent | undefined;
  const type = (selector: string, value: string) => {
    const input = el().querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const click = (text: string) => {
    [...el().querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.includes(text))!.click();
    fixture.detectChanges();
  };
  const choosePoster = (file = new File(['poster'], 'poster.png', { type: 'image/png' })) => {
    cmp().onPosterFile({ target: { files: [file], value: '' } } as unknown as Event);
    fixture.detectChanges();
    return file;
  };
  const fillToReview = () => {
    type('#cw-desc', 'Inzira\nDrama in Musanze. Lead actor, 20–30. Shooting in December.');
    type('#cw-deadline', DEADLINE);
    choosePoster();
    click('marketplace.postCasting.reviewTitle');
  };

  beforeEach(() => {
    sessionStorage.clear();
    routeId = null;
    casting = jasmine.createSpyObj<CastingService>('CastingService', ['getCall', 'createCall', 'updateCall', 'purchaseCall', 'getQuote', 'publishWithPlan', 'uploadPoster']);
    casting.getQuote.and.returnValue(of({ amount: 20000, currency: 'RWF', access_days: null }));
    casting.createCall.and.returnValue(of(saved()));
    casting.updateCall.and.returnValue(of(saved()));
    casting.uploadPoster.and.returnValue(of(saved({ poster_url: '/poster.jpg' })));
    const auth = jasmine.createSpyObj<AuthService>('AuthService', ['getMe']);
    auth.getMe.and.returnValue(of({ first_name: 'Eric', last_name: 'M', studio_name: 'Studio' } as UserProfile));
    TestBed.configureTestingModule({
      imports: [CastingWizardComponent],
      providers: [
        provideRouter([]), provideTranslateService(),
        { provide: CastingService, useValue: casting },
        { provide: AuthService, useValue: auth },
        { provide: ActivatedRoute, useFactory: () => ({ snapshot: { paramMap: convertToParamMap(routeId ? { id: routeId } : {}) } }) },
      ],
    });
    TestBed.overrideComponent(CastingWizardComponent, {
      remove: { imports: [PaymentModalComponent] },
      add: { imports: [PaymentModalStubComponent] },
    });
  });
  afterEach(() => sessionStorage.clear());

  const create = () => {
    fixture = TestBed.createComponent(CastingWizardComponent);
    fixture.detectChanges();
  };

  it('shows only description, deadline and poster inputs with two steps', () => {
    create();
    expect(el().querySelectorAll('form input, form textarea').length).toBe(3);
    expect(el().querySelector('#cw-title')).toBeNull();
    expect(el().querySelector('#cw-role-0')).toBeNull();
    expect(el().querySelectorAll('app-wizard-steps li').length).toBe(2);
  });

  it('requires a nonblank description, a future deadline and a poster', () => {
    create();
    type('#cw-desc', '   ');
    type('#cw-deadline', DEADLINE);
    cmp().next();
    expect(casting.createCall).not.toHaveBeenCalled();
    type('#cw-desc', 'Inzira');
    type('#cw-deadline', toLocalInput(new Date(Date.now() - 86400000).toISOString()));
    cmp().next();
    expect(casting.createCall).not.toHaveBeenCalled();
    type('#cw-deadline', DEADLINE);
    cmp().next();
    expect(cmp().posterError()).toBe('marketplace.postCasting.posterRequired');
    expect(casting.createCall).not.toHaveBeenCalled();
  });

  it('keeps the hidden poster picker from expanding to viewport width', () => {
    create();
    const picker = el().querySelector<HTMLInputElement>('#cw-poster')!;
    const bounds = picker.getBoundingClientRect();
    expect(bounds.width).toBeLessThanOrEqual(1);
    expect(bounds.height).toBeLessThanOrEqual(1);
    expect(getComputedStyle(picker).minHeight).toBe('0px');
  });

  it('derives API metadata and uploads the poster before review', () => {
    create();
    fillToReview();
    const payload = casting.createCall.calls.mostRecent().args[0];
    expect(payload.title).toBe('Inzira');
    expect(payload.description).toContain('Lead actor, 20–30');
    expect(payload.roles).toEqual(['marketplace.postCasting.generalApplication']);
    expect(payload.deadline_at).toBe(new Date(DEADLINE).toISOString());
    expect(casting.uploadPoster).toHaveBeenCalledTimes(1);
    expect(cmp().step()).toBe('review');
    cmp().back();
    fixture.detectChanges();
    expect(el().querySelector<HTMLTextAreaElement>('#cw-desc')!.value).toContain('Drama in Musanze');
  });

  it('keeps the form and selected file available after an upload failure', () => {
    casting.uploadPoster.and.returnValue(throwError(() => new Error('Upload failed')));
    create();
    fillToReview();
    expect(cmp().step()).toBe('details');
    expect(cmp().posterError()).toBeTruthy();
    expect(cmp().posterPreview()).toContain('blob:');
    expect(casting.getQuote).not.toHaveBeenCalled();
    casting.uploadPoster.and.returnValue(of(saved({ poster_url: '/poster.jpg' })));
    cmp().next();
    expect(cmp().step()).toBe('review');
    expect(casting.createCall).toHaveBeenCalledTimes(1);
  });

  it('rejects unsupported and oversized posters', () => {
    create();
    choosePoster(new File(['text'], 'poster.svg', { type: 'image/svg+xml' }));
    expect(cmp().posterError()).toBe('marketplace.postCasting.posterBadType');
    choosePoster(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' }));
    expect(cmp().posterError()).toBe('marketplace.postCasting.posterTooLarge');
    expect(cmp().posterPreview()).toBeNull();
  });

  it('restores a former roles draft into the description without a role builder', () => {
    TestBed.inject(DraftStoreService).save('casting:new', { step: 'roles', title: 'Saved project', description: 'Drama', roles: ['Lead', 'Supporting'] });
    create();
    expect(cmp().step()).toBe('details');
    expect(cmp().details.controls.description.value).toContain('Saved project');
    expect(cmp().details.controls.description.value).toContain('Supporting');
    expect(cmp().hasUnsavedChanges()).toBeTrue();
  });

  it('saves the draft first, then opens the fee payment for that call', () => {
    create();
    fillToReview();
    click('marketplace.postCasting.payPublish');
    expect(casting.createCall).toHaveBeenCalledTimes(1);
    expect(modal()?.service?.pendingKey).toBe('service:casting:42');
    casting.purchaseCall.and.returnValue(of({ deposit_id: 'd', status: 'Pending', message: '', amount: 20000, currency: 'RWF' }));
    modal()!.service!.initiate('0788123456').subscribe();
    expect(casting.purchaseCall).toHaveBeenCalledOnceWith(42, '0788123456');
  });

  it('a payment closed without confirmation leaves the draft unpublished', () => {
    create();
    fillToReview();
    click('marketplace.postCasting.payPublish');
    casting.getCall.and.returnValue(of(saved({ payment_status: 'Pending' })));
    modal()!.closed.emit();
    fixture.detectChanges();
    expect(cmp().step()).toBe('review');
    expect(el().textContent).not.toContain('marketplace.publication.published');
  });

  it('after payment shows Published only when the server says so', () => {
    create();
    fillToReview();
    click('marketplace.postCasting.payPublish');
    casting.getCall.and.returnValue(of(saved({ payment_status: 'Completed' })));
    modal()!.paid.emit();
    fixture.detectChanges();
    expect(el().textContent).toContain('marketplace.publication.paid');
    expect(el().textContent).not.toContain('marketplace.publication.published');

    casting.getCall.and.returnValue(of(saved({ status: 'published', payment_status: 'Completed', published_at: '2030-01-01T00:00:00Z' })));
    click('marketplace.common.refresh');
    expect(el().textContent).toContain('marketplace.publication.published');
  });

  it('publishes with no payment when the Full plan covers casting calls', () => {
    casting.getQuote.and.returnValue(of({ amount: 5000, currency: 'RWF', access_days: null, included: true }));
    casting.publishWithPlan.and.returnValue(of(saved({ status: 'published', published_at: '2030-01-01T00:00:00Z' })));
    create();
    fillToReview();
    expect(el().textContent).toContain('marketplace.postCasting.includedInPlan');
    expect(el().querySelector('.mk-price')).toBeNull();
    click('marketplace.postCasting.publishIncluded');
    expect(casting.publishWithPlan).toHaveBeenCalledOnceWith(42);
    expect(modal()).toBeUndefined();
    expect(el().textContent).toContain('marketplace.publication.published');
  });

  it('shows the per-call fee and the Full plan hint without a Full plan', () => {
    create();
    fillToReview();
    expect(el().querySelector('.mk-price')?.textContent).toContain('20,000');
    expect(el().querySelector('a[href="/producer/access"]')).not.toBeNull();
  });

  it('opens a closed call on its status instead of the editor', () => {
    routeId = '42';
    casting.getCall.and.returnValue(of(saved({ status: 'closed', payment_status: 'Completed' })));
    create();
    expect(cmp().step()).toBe('result');
    expect(el().querySelector('#cw-title')).toBeNull();
  });

  describe('editing a published call', () => {
    const live = (over: Partial<CastingCall> = {}) =>
      saved({ status: 'published', payment_status: 'Completed', published_at: '2026-10-01T00:00:00Z', poster_url: '/poster.jpg', ...over });
    const toReview = () => {
      // Project overview
      click('marketplace.postCasting.reviewTitle');
    };

    it('opens the editor and saves live with no fee and no unchanged deadline', () => {
      routeId = '42';
      casting.getCall.and.returnValue(of(live()));
      casting.updateCall.and.returnValue(of(live({ title: 'Inzira II' })));
      create();
      expect(el().querySelector('#cw-desc')).not.toBeNull();
      type('#cw-desc', 'Inzira II');
      click('marketplace.postCasting.reviewTitle');
      expect(casting.getQuote).not.toHaveBeenCalled();
      expect(el().textContent).toContain('marketplace.postCasting.liveEditNote');
      expect(el().textContent).not.toContain('marketplace.postCasting.payPublish');

      click('marketplace.postCasting.saveChanges');
      const [id, payload] = casting.updateCall.calls.mostRecent().args;
      expect(id).toBe(42);
      expect(payload.description).toBe('Inzira II');
      expect(payload.title).toBe('Inzira');
      expect(payload.roles).toEqual(['Lead']);
      expect('deadline_at' in payload).toBeFalse();
      expect(cmp().step()).toBe('result');
      expect(TestBed.inject(ToastService).notifications()).toContain(jasmine.objectContaining({ message: 'marketplace.postCasting.changesLive', tone: 'success' }));
    });

    it('lets the deadline move later once, never earlier', () => {
      routeId = '42';
      casting.getCall.and.returnValue(of(live()));
      create();
      const deadline = cmp().details.controls.deadline_at;
      deadline.setValue(toLocalInput(new Date(Date.now() + 2 * 86400000).toISOString()));
      expect(deadline.hasError('earlier')).toBeTrue();
      const later = toLocalInput(new Date(Date.now() + 14 * 86400000).toISOString());
      deadline.setValue(later);
      expect(deadline.valid).toBeTrue();

      toReview();
      click('marketplace.postCasting.saveChanges');
      expect(casting.updateCall.calls.mostRecent().args[1].deadline_at).toBe(new Date(later).toISOString());
    });

    it('locks the deadline once it has been extended', () => {
      routeId = '42';
      casting.getCall.and.returnValue(of(live({ deadline_extended_at: '2026-10-05T00:00:00Z' })));
      create();
      expect(el().querySelector<HTMLInputElement>('#cw-deadline')!.disabled).toBeTrue();
      expect(el().textContent).toContain('marketplace.postCasting.deadlineLocked');
    });

    it('shows a closed call on its status instead of the editor', () => {
      routeId = '42';
      casting.getCall.and.returnValue(of(live({ deadline_at: new Date(Date.now() - 60000).toISOString() })));
      create();
      expect(cmp().step()).toBe('result');
    });
  });
});
