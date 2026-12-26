import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AnalyticsService } from './analytics.service';
import { AdsService, selectBanner } from './ads.service';
import { AuthService } from './auth.service';
import { Ad } from '../../shared/models/cms.interface';

const BASE = `${environment.apiUrl}/ads`;

describe('AdsService', () => {
  let service: AdsService;
  let http: HttpTestingController;
  let visitor: string | undefined;

  beforeEach(() => {
    visitor = 'test-visitor';
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
      { provide: AnalyticsService, useValue: { context: () => visitor ? { visitor } : undefined } },
      { provide: AuthService, useValue: { sessionVersion: () => 0 } },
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

  it('shares concurrent delivery in one context and fetches fresh tokens for later delivery', () => {
    const seen: string[] = [];
    const request = () => service.list('home_banner').subscribe(list => seen.push(list[0].delivery_token!));
    const ad = { id: 1, name: 'MTN', creative_url: '/ad.jpg', target_url: '', placement: 'home_banner' };
    request();
    request();
    http.expectOne(r => r.url === `${BASE}/`).flush([{ ...ad, delivery_token: 'first' }]);
    request();
    http.expectOne(r => r.url === `${BASE}/`).flush([{ ...ad, delivery_token: 'second' }]);
    expect(seen).toEqual(['first', 'first', 'second']);
  });

  it('keeps concurrent responses isolated when the visitor changes', () => {
    service.list('home_banner').subscribe();
    visitor = 'other-visitor';
    service.list('home_banner').subscribe();
    for (const id of ['test-visitor', 'other-visitor']) {
      http.expectOne(r => r.headers.get('X-Ad-Visitor') === id).flush([]);
    }
  });

  it('cycles eligible peers without promoting lower-priority, expired or missing creatives', () => {
    const ads: Ad[] = [5, 4, 3, 2, 1].map(id => ({
      id, name: 'Sponsor', priority: id < 3 ? 3 : 5, placement: 'home_banner',
      creative_url: id === 3 ? null : '/banner.png', target_url: '',
    }));
    ads.push({ ...ads[0], id: 6, priority: 10, ends_at: '2000-01-01T00:00:00Z' });
    expect(selectBanner(ads)?.id).toBe(4);
    expect(selectBanner(ads, 4)?.id).toBe(5);
    expect(selectBanner(ads, 5)?.id).toBe(4);
    expect(selectBanner(ads.filter(ad => ad.id < 3), 5)?.id).toBe(1);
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

  it('sends completion after a pending playback start is accepted', async () => {
    const ad: Ad = { id: 3, name: 'Video', placement: 'home_banner', creative_url: '/ad.mp4',
      target_url: '', delivery_token: 'delivery' };
    service.trackVideo(ad, 'video_start');
    service.trackVideo(ad, 'video_complete');
    const start = http.expectOne(`${BASE}/3/video_start/`);
    http.expectNone(`${BASE}/3/video_complete/`);
    start.flush(null, { status: 204, statusText: 'No Content' });
    await new Promise(resolve => setTimeout(resolve, 0));
    http.expectOne(`${BASE}/3/video_complete/`).flush(null, { status: 204, statusText: 'No Content' });
  });
});
