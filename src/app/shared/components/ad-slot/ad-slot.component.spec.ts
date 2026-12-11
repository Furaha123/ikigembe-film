import { PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { AdSlotComponent, AD_VISIBLE_MS } from './ad-slot.component';
import { AdsService } from '../../../core/services/ads.service';
import { DataSaverService } from '../../../core/services/data-saver.service';
import { Ad } from '../../models/cms.interface';

const AD: Ad = { id: 7, name: 'MTN MoMo', creative_url: 'https://cdn.test/momo.jpg', target_url: 'https://mtn.rw/momo', placement: 'home_banner' };

/** Minimal IntersectionObserver stand-in that lets tests drive visibility. */
class FakeObserver {
  static instances: FakeObserver[] = [];
  observed: Element[] = [];
  disconnected = false;
  constructor(public cb: IntersectionObserverCallback) { FakeObserver.instances.push(this); }
  observe(el: Element) { this.observed.push(el); }
  disconnect() { this.disconnected = true; }
  unobserve() { /* noop */ }
  takeRecords() { return []; }
  emit(ratio: number) {
    this.cb([{ isIntersecting: ratio > 0, intersectionRatio: ratio } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}

describe('AdSlotComponent', () => {
  let fixture: ComponentFixture<AdSlotComponent>;
  let ads: jasmine.SpyObj<AdsService>;
  let saver: { isActive: ReturnType<typeof signal<boolean>> };
  let realIO: typeof IntersectionObserver;

  const el = () => fixture.nativeElement as HTMLElement;
  const observer = () => FakeObserver.instances[FakeObserver.instances.length - 1];

  const setup = (platform: 'browser' | 'server' = 'browser', preview = false) => {
    TestBed.configureTestingModule({
      imports: [AdSlotComponent],
      providers: [
        provideTranslateService(),
        { provide: AdsService, useValue: ads },
        { provide: DataSaverService, useValue: saver },
        { provide: PLATFORM_ID, useValue: platform },
      ],
    });
    fixture = TestBed.createComponent(AdSlotComponent);
    fixture.componentRef.setInput('placement', 'home_banner');
    fixture.componentRef.setInput('preview', preview);
    fixture.detectChanges();
  };

  beforeEach(() => {
    ads = jasmine.createSpyObj<AdsService>('AdsService', ['list', 'trackImpression', 'trackClick']);
    ads.list.and.returnValue(of([AD]));
    saver = { isActive: signal(false) };
    FakeObserver.instances = [];
    realIO = window.IntersectionObserver;
    (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = FakeObserver;
  });
  afterEach(() => {
    window.IntersectionObserver = realIO;
  });

  it('renders the first ad, labelled as sponsored, with a lazy image and meaningful alt', () => {
    setup();
    expect(ads.list).toHaveBeenCalledOnceWith('home_banner');
    expect(el().querySelector('.ad-label')?.textContent).toContain('ads.sponsored');
    const img = el().querySelector('img')!;
    expect(img.getAttribute('alt')).toBe('MTN MoMo');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('src')).toBe(AD.creative_url);
    expect(el().querySelector('.ad-fallback')).toBeNull();
  });

  it('shows a skeleton through API and media loading, then clears it on success', () => {
    const response = new Subject<Ad[]>();
    ads.list.and.returnValue(response);
    setup();
    expect(el().querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(el().querySelector('a')).toBeNull();
    response.next([AD]);
    fixture.detectChanges();
    expect(el().querySelector('.ad-media-skeleton')).toBeTruthy();
    const img = el().querySelector('img')!;
    Object.defineProperty(img, 'naturalWidth', { value: 1200 });
    Object.defineProperty(img, 'naturalHeight', { value: 400 });
    img.dispatchEvent(new Event('load'));
    fixture.detectChanges();
    expect(el().querySelector('.ad-skeleton')).toBeNull();
    expect(el().querySelector('aside')?.getAttribute('aria-busy')).toBe('false');
  });

  it('hides the loading slot if the API fails', () => {
    const response = new Subject<Ad[]>();
    ads.list.and.returnValue(response);
    setup();
    response.error(new Error('Network failure'));
    fixture.detectChanges();
    expect(el().children.length).toBe(0);
  });

  it('warns in development for a missing asset and never creates an empty image', () => {
    const warning = spyOn(console, 'warn');
    ads.list.and.returnValue(of([{ ...AD, creative_url: '  ' }]));
    setup();
    expect(warning).toHaveBeenCalledWith(jasmine.stringContaining('Active ad 7'));
    expect(el().querySelector('img')).toBeNull();
    expect(el().querySelector('.ad-skeleton')).toBeNull();
  });

  it('ignores stale image events and allows a replacement asset to load', () => {
    setup();
    const oldImage = el().querySelector('img')!;
    fixture.componentInstance.ad.set({ ...AD, creative_url: 'https://cdn.test/new.jpg' });
    oldImage.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el().querySelector('img')?.getAttribute('src')).toBe('https://cdn.test/new.jpg');
    expect(el().querySelector('.ad-media-skeleton')).toBeTruthy();
  });

  it('opens the target in a new tab with noopener noreferrer sponsored', () => {
    setup();
    const a = el().querySelector('a')!;
    expect(a.getAttribute('href')).toBe('https://mtn.rw/momo');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer sponsored');
  });

  it('tracks the click without preventing the link navigation', () => {
    setup();
    const a = el().querySelector('a')!;
    const evt = new MouseEvent('click', { cancelable: true });
    a.addEventListener('click', e => e.preventDefault(), { once: true }); // keep the test page in place
    a.dispatchEvent(evt);
    expect(ads.trackClick).toHaveBeenCalledOnceWith(7);
  });

  it('renders nothing when there is no live ad', () => {
    ads.list.and.returnValue(of([]));
    setup();
    expect(el().querySelector('aside')).toBeNull();
    expect(el().children.length).toBe(0);
  });

  it('never requests or tracks on the server', () => {
    setup('server');
    expect(ads.list).not.toHaveBeenCalled();
    expect(el().querySelector('aside')).toBeNull();
  });

  it('does not load ad images when data saver is on', () => {
    saver.isActive.set(true);
    setup();
    expect(ads.list).not.toHaveBeenCalled();
    expect(el().querySelector('img')).toBeNull();
  });

  it('counts one impression after >= 50 % visibility for >= 1 s — once per page view', fakeAsync(() => {
    setup();
    const io = observer();
    expect(io.observed.length).toBe(1);

    io.emit(0.6);
    tick(AD_VISIBLE_MS - 1);
    expect(ads.trackImpression).not.toHaveBeenCalled();
    tick(1);
    expect(ads.trackImpression).toHaveBeenCalledOnceWith(7);

    io.emit(0);
    io.emit(1);
    tick(AD_VISIBLE_MS * 3);
    fixture.detectChanges();
    expect(ads.trackImpression).toHaveBeenCalledTimes(1);
  }));

  it('renders preview media without creating an impression observer or tracking clicks', () => {
    setup('browser', true);
    expect(ads.list).toHaveBeenCalledOnceWith('home_banner', true);
    expect(el().querySelector('img')?.getAttribute('src')).toBe(AD.creative_url);
    expect(FakeObserver.instances.length).toBe(0);
    fixture.componentInstance.onClick(AD);
    expect(ads.trackClick).not.toHaveBeenCalled();
    expect(ads.trackImpression).not.toHaveBeenCalled();
  });

  it('does not count a glimpse shorter than 1 s or less than half visible', fakeAsync(() => {
    setup();
    const io = observer();
    io.emit(0.3);
    tick(AD_VISIBLE_MS * 2);
    io.emit(0.8);
    tick(AD_VISIBLE_MS / 2);
    io.emit(0);
    tick(AD_VISIBLE_MS * 2);
    expect(ads.trackImpression).not.toHaveBeenCalled();
  }));
  it('renders supplied URLs even when the hostname or path mentions placeholders', () => {
    ads.list.and.returnValue(of([{ ...AD, creative_url: 'https://placehold.co/1200x400?text=Banner' }]));
    setup();
    expect(el().querySelector('img')?.getAttribute('src')).toBe('https://placehold.co/1200x400?text=Banner');
    expect(el().querySelector('.ad-fallback')).toBeNull();
    fixture.componentInstance.ad.set({ ...AD, creative_url: '/ads/creatives/placeholder-banner.png' });
    fixture.detectChanges();
    expect(el().querySelector('img')?.getAttribute('src')).toBe('/ads/creatives/placeholder-banner.png');
    expect(el().querySelector('.ad-fallback')).toBeNull();
  });

  it('shows a branded fallback only when no creative URL is supplied', () => {
    setup();
    fixture.componentInstance.ad.set({ ...AD, creative_url: null }); fixture.detectChanges();
    expect(el().querySelector('img')).toBeNull();
    expect(el().querySelector('.ad-fallback')).toBeTruthy();
    expect(el().querySelector('a')?.getAttribute('href')).toBe(AD.target_url);
    fixture.componentInstance.ad.set({ ...AD, creative_url: '' }); fixture.detectChanges();
    expect(el().querySelector('img')).toBeNull();
    expect(el().querySelector('.ad-fallback')).toBeTruthy();
  });

  it('replaces a failed image without displaying a broken image icon', () => {
    setup();
    el().querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el().querySelector('img')).toBeNull();
    expect(el().querySelector('.ad-label')).toBeTruthy();
    expect(el().querySelector('.ad-skeleton')).toBeNull();
    expect(el().querySelector('.ad-fallback__name')?.textContent).toBe(AD.name);
  });

  it('displays successfully loaded creatives regardless of their dimensions', () => {
    setup();
    const img = el().querySelector('img')!;
    Object.defineProperty(img, 'naturalWidth', { value: 1200, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 400, configurable: true });
    img.dispatchEvent(new Event('load')); fixture.detectChanges();
    expect(img.classList.contains('ad-img--loaded')).toBeTrue();
    Object.defineProperty(img, 'naturalWidth', { value: 100 });
    img.dispatchEvent(new Event('load')); fixture.detectChanges();
    expect(el().querySelector('img')).toBe(img);
    expect(img.classList.contains('ad-img--loaded')).toBeTrue();
    expect(el().querySelector('.ad-fallback')).toBeNull();
    expect(el().querySelector('.ad-skeleton')).toBeNull();
  });

  it('keeps placeholder URLs out of fallback text and labels', () => {
    ads.list.and.returnValue(of([{ ...AD, name: 'https://placehold.co/1200', creative_url: null }]));
    setup();
    expect(el().textContent).not.toContain('https://');
    expect(el().querySelector('a')?.getAttribute('aria-label')).toContain('Ikigembe');
  });

});
