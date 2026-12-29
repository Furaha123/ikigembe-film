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
    ads = jasmine.createSpyObj<AdsService>('AdsService', ['list', 'trackImpression', 'trackClick', 'trackVideo', 'activateVideo', 'releaseVideo']);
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
    expect(el().querySelector('.ad-banner-label')?.textContent).toContain('ads.sponsored');
    const img = el().querySelector('img')!;
    expect(img.getAttribute('alt')).toBe('MTN MoMo');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('src')).toBe(AD.creative_url);
    expect(el().querySelector('.ad-fallback')).toBeNull();
  });

  it('reserves a media frame once a campaign arrives and clears its loading state on success', () => {
    const response = new Subject<Ad[]>();
    ads.list.and.returnValue(response);
    setup();
    expect(el().querySelector('aside')).toBeNull();
    expect(el().querySelector('.ad-skeleton')).toBeTruthy();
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
    el().querySelector('img')!.dispatchEvent(new Event('load'));
    const a = el().querySelector('a')!;
    const evt = new MouseEvent('click', { cancelable: true });
    a.addEventListener('click', e => e.preventDefault());
    a.dispatchEvent(evt);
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
    el().querySelector('img')!.dispatchEvent(new Event('load'));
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
    el().querySelector('img')!.dispatchEvent(new Event('load'));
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

  it('collapses the primary banner if no creative URL is supplied', () => {
    setup();
    fixture.componentInstance.ad.set({ ...AD, creative_url: null }); fixture.detectChanges();
    expect(el().querySelector('img')).toBeNull();
    expect(el().querySelector('aside')).toBeNull();
    fixture.componentInstance.ad.set({ ...AD, creative_url: '' }); fixture.detectChanges();
    expect(el().querySelector('img')).toBeNull();
    expect(el().querySelector('aside')).toBeNull();
  });

  it('replaces a failed image without displaying a broken image icon', () => {
    setup();
    el().querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el().querySelector('img')).toBeNull();
    expect(el().querySelector('aside')).toBeNull();
    expect(el().querySelector('.ad-skeleton')).toBeNull();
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
    expect(el().querySelector('a')).toBeNull();
  });

  it('refreshes an expired campaign while mounted', fakeAsync(() => {
    ads.list.and.returnValues(of([{ ...AD, ends_at: new Date(Date.now() + 2000).toISOString() }]), of([]));
    setup();
    expect(el().querySelector('img')).toBeTruthy();
    tick(2000);
    fixture.detectChanges();
    expect(ads.list).toHaveBeenCalledTimes(2);
    expect(el().querySelector('aside')).toBeNull();
  }));

  const videoAd: Ad = { ...AD, creative_type: 'video', creative_url: '/ad.mp4', poster_url: '/poster.png' };

  it('uses a poster without a video request until the visibility threshold is met', async () => {
    ads.list.and.returnValue(of([videoAd]));
    setup();
    const video = el().querySelector('video')!;
    const play = spyOn(video, 'play').and.resolveTo();
    const pause = spyOn(video, 'pause');
    expect(video.getAttribute('src')).toBeNull();
    expect(video.preload).toBe('none');
    expect(el().querySelector('.ad-poster')?.getAttribute('src')).toBe('/poster.png');
    observer().emit(0.3);
    expect(play).not.toHaveBeenCalled();
    observer().emit(0.6);
    expect(play).toHaveBeenCalledTimes(1);
    expect(video.muted).toBeTrue();
    expect(ads.trackVideo).not.toHaveBeenCalled();
    video.dispatchEvent(new Event('playing'));
    video.dispatchEvent(new Event('playing'));
    observer().emit(0);
    expect(pause).toHaveBeenCalled();
    video.dispatchEvent(new Event('ended'));
    video.dispatchEvent(new Event('ended'));
    expect(ads.trackVideo.calls.allArgs()).toEqual([[videoAd, 'video_start'], [videoAd, 'video_complete']]);
  });

  it('leaves the poster and a manual control when autoplay is rejected', async () => {
    ads.list.and.returnValue(of([videoAd]));
    setup();
    const video = el().querySelector('video')!;
    const play = spyOn(video, 'play').and.rejectWith(new DOMException('Blocked', 'NotAllowedError'));
    observer().emit(1);
    await fixture.whenStable();
    observer().emit(0);
    observer().emit(1);
    expect(play).toHaveBeenCalledTimes(1);
    expect(el().querySelector('.ad-poster')).toBeTruthy();
    el().querySelector<HTMLButtonElement>('.ad-video-control')!.click();
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('suppresses autoplay under reduced motion and Data Saver', () => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    spyOnProperty(media, 'matches').and.returnValue(true);
    const matchMedia = window.matchMedia.bind(window);
    spyOn(window, 'matchMedia').and.callFake(query => query.includes('reduced-motion') ? media : matchMedia(query));
    ads.list.and.returnValue(of([videoAd]));
    setup();
    const video = el().querySelector('video')!;
    const play = spyOn(video, 'play').and.resolveTo();
    observer().emit(1);
    expect(play).not.toHaveBeenCalled();
    saver.isActive.set(true);
    fixture.detectChanges();
    expect(video.getAttribute('src')).toBeNull();
  });

  it('retains a valid poster after a video load error, without recording an impression', fakeAsync(() => {
    ads.list.and.returnValue(of([videoAd]));
    setup();
    el().querySelector('img')!.dispatchEvent(new Event('load'));
    const video = el().querySelector('video')!;
    spyOn(video, 'play').and.resolveTo();
    observer().emit(0.6);
    video.dispatchEvent(new Event('error'));
    tick(AD_VISIBLE_MS);
    fixture.detectChanges();
    expect(el().querySelector('.ad-poster')).toBeTruthy();
    expect(el().querySelector('.ad-video-control')).toBeNull();
    expect(ads.trackImpression).not.toHaveBeenCalled();
  }));

});
