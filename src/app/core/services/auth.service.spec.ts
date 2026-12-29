import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';
import {
  AuthService, RESEND_COOLDOWN_SECONDS, RESEND_RATE_LIMITED_COOLDOWN_SECONDS, ResendVerificationResult, resendCooldownLabel,
} from './auth.service';

const URL = `${environment.apiUrl}/auth/resend-verification/`;

describe('AuthService.requestVerificationEmail', () => {
  let service: AuthService;
  let http: HttpTestingController;
  let result: ResendVerificationResult | undefined;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    result = undefined;
  });
  afterEach(() => http.verify());

  it('200 → sent, short cooldown, no extra wording (same for known and unknown emails)', () => {
    service.requestVerificationEmail('someone@example.com').subscribe(r => (result = r));
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ email: 'someone@example.com' });
    req.flush({ detail: 'If an account exists, a link was sent.' });
    expect(result).toEqual({ sent: true, message: null, cooldownSeconds: RESEND_COOLDOWN_SECONDS });
  });

  it('429 → translated message (not the English detail) and the long cooldown', () => {
    service.requestVerificationEmail('a@b.rw').subscribe(r => (result = r));
    http.expectOne(URL).flush(
      { detail: 'Too many requests. Please wait before requesting another link.' },
      { status: 429, statusText: 'Too Many Requests' },
    );
    expect(result).toEqual({ sent: false, message: 'auth.common.resendTooMany', cooldownSeconds: RESEND_RATE_LIMITED_COOLDOWN_SECONDS });
    expect(RESEND_RATE_LIMITED_COOLDOWN_SECONDS).toBe(15 * 60);
  });

  it('other errors keep showing the backend text, without a cooldown', () => {
    service.requestVerificationEmail('bad').subscribe(r => (result = r));
    http.expectOne(URL).flush({ email: ['Enter a valid email address.'] }, { status: 400, statusText: 'Bad Request' });
    expect(result).toEqual({ sent: false, message: 'Enter a valid email address.', cooldownSeconds: 0 });
  });

  it('errors without a message leave the page\'s own fallback to decide', () => {
    service.requestVerificationEmail('a@b.rw').subscribe(r => (result = r));
    http.expectOne(URL).flush(null, { status: 500, statusText: 'Server Error' });
    expect(result).toEqual({ sent: false, message: null, cooldownSeconds: 0 });
  });
});

describe('resendCooldownLabel', () => {
  it('seconds under a minute, whole minutes above', () => {
    expect(resendCooldownLabel(59)).toEqual({ key: 'auth.common.resendIn', n: 59 });
    expect(resendCooldownLabel(60)).toEqual({ key: 'auth.common.resendIn', n: 60 });
    expect(resendCooldownLabel(900)).toEqual({ key: 'auth.common.resendInMinutes', n: 15 });
    expect(resendCooldownLabel(61)).toEqual({ key: 'auth.common.resendInMinutes', n: 2 });
  });
});

describe('AuthService.changePassword', () => {
  let service: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.verify(); localStorage.clear(); });

  it('sends the confirmation and switches to the new session the API returns', () => {
    service.changePassword('OldPass1!', 'NewPass2!', 'NewPass2!').subscribe();
    const req = http.expectOne(`${environment.apiUrl}/auth/change-password/`);
    expect(req.request.body).toEqual({ current_password: 'OldPass1!', new_password: 'NewPass2!', confirm_password: 'NewPass2!' });
    req.flush({ access: 'new-access', user: { first_name: 'A', last_name: 'B', role: 'Viewer' } });
    expect(service.getAccessToken()).toBe('new-access');
  });
});
describe('AuthService producer avatar', () => {
  let service: AuthService;
  let http: HttpTestingController;
  const profileUrl = `${environment.apiUrl}/producer/profile/`;
  const onboardingUrl = `${environment.apiUrl}/producer/onboarding/`;
  const onboarding = { country: 'Rwanda', bio: 'Independent filmmaker based in Kigali.', experience: 'new' };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => { http.verify(); localStorage.clear(); });

  it('uses the upgrade credentials and applies the saved onboarding photo before a stale profile read', () => {
    service.upgradeToProducer().subscribe();
    http.expectOne(`${environment.apiUrl}/auth/upgrade-to-producer/`).flush({
      access: 'producer-access',
      user: { first_name: 'Aline', role: 'Producer', permissions: ['movies.add_movie'] },
    });
    expect(service.userRole()).toBe('Producer');
    expect(service.getAccessToken()).toBe('producer-access');
    service.getProducerProfile().subscribe();
    const read = http.expectOne(profileUrl);

    const photo = new File(['photo'], 'portrait.png', { type: 'image/png' });
    service.submitProducerOnboarding(onboarding, photo).subscribe();
    const submission = http.expectOne(onboardingUrl);
    expect(submission.request.body instanceof FormData).toBeTrue();
    expect(submission.request.body.get('avatar').name).toBe(photo.name);
    expect(submission.request.body.get('bio')).toBe(onboarding.bio);
    submission.flush({ onboarding_completed: true, avatar_url: '/saved.png' });
    read.flush({ avatar_url: '/old.png' });

    expect(service.onboardingComplete()).toBeTrue();
    expect(service.producerAvatarUrl()).toBe('/saved.png');
  });

  it('preserves state after failure and reconciles a retry with the committed photo', () => {
    service.getProducerProfile().subscribe();
    http.expectOne(profileUrl).flush({ avatar_url: '/previous.png' });
    service.submitProducerOnboarding(onboarding, null).subscribe({ error: () => undefined });
    const submission = http.expectOne(onboardingUrl);
    expect(submission.request.body).toEqual(onboarding);
    submission.flush(null, { status: 503, statusText: 'Service Unavailable' });
    expect(service.onboardingComplete()).toBeFalse();
    expect(service.producerAvatarUrl()).toBe('/previous.png');

    service.submitProducerOnboarding(onboarding, null).subscribe();
    http.expectOne(onboardingUrl).flush(
      { onboarding_completed: true, avatar_url: '/committed.png' },
      { status: 409, statusText: 'Conflict' },
    );
    expect(service.onboardingComplete()).toBeTrue();
    expect(service.producerAvatarUrl()).toBe('/committed.png');
  });

  it('ignores a save response after logout', () => {
    const saved = jasmine.createSpy('saved');
    service.submitProducerOnboarding(onboarding, null).subscribe(saved);
    const submission = http.expectOne(onboardingUrl);
    service.logout();
    http.expectOne(`${environment.apiUrl}/auth/logout/`).flush({});
    submission.flush({ onboarding_completed: true, avatar_url: '/signed-out.png' });
    expect(saved).not.toHaveBeenCalled();
    expect(service.onboardingComplete()).toBeFalse();
    expect(service.producerAvatarUrl()).toBeNull();
  });

  it('shares the request and keeps a successful save when a stale read completes', () => {
    service.getProducerProfile().subscribe();
    service.getProducerProfile().subscribe();
    const read = http.expectOne({ method: 'GET', url: profileUrl });

    service.saveProducerProfile(new FormData()).subscribe();
    http.expectOne({ method: 'PATCH', url: profileUrl }).flush({ avatar_url: '/new.jpg' });
    read.flush({ avatar_url: '/old.jpg' });

    expect(service.producerAvatarUrl()).toBe('/new.jpg');
    service.getProducerProfile().subscribe(profile => expect(profile.avatar_url).toBe('/new.jpg'));
  });

  it('preserves the avatar after a failed save and clears it after removal', () => {
    service.getProducerProfile().subscribe();
    http.expectOne(profileUrl).flush({ avatar_url: '/old.jpg' });

    service.saveProducerProfile(new FormData()).subscribe({ error: () => undefined });
    http.expectOne(profileUrl).flush(null, { status: 400, statusText: 'Bad Request' });
    expect(service.producerAvatarUrl()).toBe('/old.jpg');

    service.saveProducerProfile(new FormData()).subscribe();
    http.expectOne(profileUrl).flush({ avatar_url: null });
    expect(service.producerAvatarUrl()).toBeNull();
  });

  it('ignores a producer profile response from a session that signed out', () => {
    service.getProducerProfile().subscribe();
    const read = http.expectOne(profileUrl);

    service.logout();
    http.expectOne(`${environment.apiUrl}/auth/logout/`).flush({});
    read.flush({ avatar_url: '/previous-account.jpg' });

    expect(service.producerAvatarUrl()).toBeNull();
    service.syncProducerAvatar();
    http.expectNone(profileUrl);
  });

  it('keeps the fallback for an older response without an avatar URL', () => {
    service.getProducerProfile().subscribe();
    http.expectOne(profileUrl).flush({ name: 'Aline' });
    expect(service.producerAvatarUrl()).toBeNull();
  });
});
