import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';
import { AnalyticsService } from './analytics.service';
import { AdsService } from './ads.service';

const BASE = `${environment.apiUrl}/ads`;

describe('AdsService', () => {
  let service: AdsService;
  let http: HttpTestingController;
  let visitor: string | undefined;

  beforeEach(() => {
    visitor = 'test-visitor';
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(), provideHttpClientTesting(),
      { provide: AnalyticsService, useValue: { context: () => visitor ? { visitor } : undefined } },
    ] });
    service = TestBed.inject(AdsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('lists live ads for a placement', () => {
    service.list('home_banner').subscribe(list => expect(list.length).toBe(1));
    const req = http.expectOne(r => r.url === `${BASE}/`);
    expect(req.request.params.get('placement')).toBe('home_banner');
    req.flush([{ id: 1, name: 'MTN', creative_url: 'https://cdn/x.jpg', target_url: 'https://mtn.rw', placement: 'home_banner' }]);
  });

  it('uses the admin preview endpoint without sharing visitor identity', () => {
    service.list('home_inline', true).subscribe();
    const req = http.expectOne(r => r.url.endsWith('/admin/dashboard/cms/ads/'));
    expect(req.request.params.get('preview')).toBe('1');
    expect(req.request.headers.has('X-Ad-Visitor')).toBeFalse();
    req.flush([]);
  });

  it('skips analytics when consent context or a delivery token is missing', () => {
    service.trackImpression(3);
    visitor = undefined;
    service.trackClick(3, 'delivery');
    expect(http.match(r => r.method === 'POST')).toEqual([]);
  });

  it('turns a failed list request into an empty list', () => {
    let result: unknown;
    service.list('sidebar').subscribe(list => (result = list));
    http.expectOne(r => r.url === `${BASE}/`).flush({ error: 'x' }, { status: 500, statusText: 'Error' });
    expect(result).toEqual([]);
  });

  it('posts impressions and clicks and ignores failures, including 429', () => {
    service.trackImpression(3, 'delivery');
    service.trackClick(3, 'delivery');
    const imp = http.expectOne(`${BASE}/3/impression/`);
    const click = http.expectOne(`${BASE}/3/click/`);
    expect(imp.request.method).toBe('POST');
    expect(imp.request.body).toEqual({ visitor, delivery_token: 'delivery' });
    expect(click.request.method).toBe('POST');
    expect(() => {
      imp.flush({ error: 'Too many requests.' }, { status: 429, statusText: 'Too Many Requests' });
      click.flush(null, { status: 204, statusText: 'No Content' });
    }).not.toThrow();
  });
});
