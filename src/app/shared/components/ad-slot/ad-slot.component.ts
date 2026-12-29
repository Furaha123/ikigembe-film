import {
  AfterViewChecked, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Input, NgZone, OnChanges, OnDestroy, SimpleChanges, Output, EventEmitter, PLATFORM_ID, ViewChild, inject, signal, computed, effect, isDevMode,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, of, Subscription } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { AdsService, isPrimaryBanner } from '../../../core/services/ads.service';
import { DataSaverService } from '../../../core/services/data-saver.service';
import { Ad, AdPlacement } from '../../models/cms.interface';

/** An impression counts once the creative is >= 50 % visible for >= 1 s. */
export const AD_VISIBLE_RATIO = 0.5;
export const AD_VISIBLE_MS = 1000;

/**
 * One sponsored slot. Renders nothing (no box, no layout shift) when there is
 * no live ad, the request fails, data saver is on, or during SSR. A skeleton
 * reserves the slot while fetching; missing media uses a branded fallback. Tracking is
 * browser-only and never blocks navigation.
 */
@Component({
  selector: 'app-ad-slot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './ad-slot.component.html',
  styleUrls: ['./ad-slot.component.scss'],
})
export class AdSlotComponent implements OnChanges, AfterViewChecked, OnDestroy {
  @Input({ required: true }) placement!: AdPlacement;

  @Input() preview = false;
  @Input() hero = false;
  @Input() autoplay = true;
  @Input() selectedAd?: Ad;
  @Input() candidateIndex = 0;
  @Input() deferDelivery = false;
  @Output() creativeReady = new EventEmitter<Ad>();
  @Output() creativeFailed = new EventEmitter<Ad>();
  @Output() creativeEnded = new EventEmitter<Ad>();

  @ViewChild('video') videoRef?: ElementRef<HTMLVideoElement>;
  @ViewChild('creative') creativeRef?: ElementRef<HTMLElement>;

  private readonly ads = inject(AdsService);
  private readonly dataSaver = inject(DataSaverService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  ad = signal<Ad | null>(null);
  readonly loading = signal(false);
  readonly videoPlaying = signal(false);
  private videoStarted = false;
  private videoCompleted = false;
  private clicked = false;
  private autoplayRejected = false;
  private playAttempt?: object;
  private manualPause = false;
  private manualPlay = false;
  private request?: Subscription;
  private visible = false;
  private durationTimer?: ReturnType<typeof setTimeout>;
  private expiryTimer?: ReturnType<typeof setTimeout>;
  private reducedMotion?: MediaQueryList;
  private mobileViewport?: MediaQueryList;
  readonly mobile = signal(false);
  readonly videoFailed = signal(false);
  readonly posterFailed = signal(false);
  readonly mobileFailed = signal(false);
  readonly videoFrameReady = signal(false);
  get primaryBanner(): boolean { return isPrimaryBanner(this.placement); }
  get reserveSpace(): boolean {
    return !this.hero && (this.loading() || (this.deferDelivery && isPlatformBrowser(this.platformId) && !this.dataSaver.isActive()));
  }
  readonly mobileSource = computed(() => this.primaryBanner && this.mobile() && !this.mobileFailed()
    ? this.ad()?.mobile_creative_url?.trim() : null);
  readonly posterSource = computed(() => this.posterFailed() ? null : this.ad()?.poster_url?.trim());
  private readonly updateViewport = (): void => {
    this.mobile.set(!!this.mobileViewport?.matches);
    if (this.ad() && this.primaryBanner) this.resetMedia();
  };
  private readonly rejectedUrl = signal<string | null>(null);
  readonly loadedUrl = signal<string | null>(null);
  readonly displayName = computed(() => {
    const name = (this.ad()?.advertiser_name || this.ad()?.name)?.trim();
    return name && !/^(https?:\/\/|www\.)/i.test(name) ? name : 'Ikigembe';
  });
  readonly creativeSource = computed(() => {
    const source = this.mobileSource() || this.ad()?.creative_url?.trim();
    if (!source || source === this.rejectedUrl()) return null;
    return source;
  });
  readonly mediaLoading = computed(() => !!this.creativeSource() && !this.loadedUrl() && !this.videoFailed());

  constructor() {
    effect(() => {
      this.dataSaver.isActive();
      this.syncPlayback();
    });
    effect(() => {
      const ad = this.ad();
      if (isDevMode() && ad && !this.creativeSource()) {
        console.warn(`[AdSlot] Active ad ${ad.id} (${this.placement}) has a missing or unusable banner asset.`);
      }
    });
  }

  onImageLoad(ad: Ad): void {
    if (this.ad() !== ad) return;
    if (this.loadedUrl() === this.creativeSource()) return;
    this.loadedUrl.set(this.creativeSource());
    if (this.visible) this.scheduleImpression(ad);
    this.creativeReady.emit(ad);
  }

  rejectCreative(ad: Ad): void {
    if (this.ad() === ad) {
      if (this.mobileSource()) {
        this.resetMedia();
        this.mobileFailed.set(true);
        return;
      }
      this.loadedUrl.set(null);
      this.rejectedUrl.set(ad.creative_url?.trim() ?? null);
      this.clearTimer();
      this.creativeFailed.emit(ad);
    }
  }

  private observer: IntersectionObserver | null = null;
  private observedEl: HTMLElement | null = null;
  private visibleTimer: ReturnType<typeof setTimeout> | null = null;
  /** Ads already counted during this page view. */
  private readonly counted = new Set<number>();

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['placement'] && !changes['preview'] && !changes['selectedAd'] && !changes['candidateIndex'] && !changes['deferDelivery']) {
      this.syncPlayback();
      return;
    }
    if (this.deferDelivery || !isPlatformBrowser(this.platformId) || (this.dataSaver.isActive() && !this.preview)) return;
    if (!this.reducedMotion && typeof matchMedia === 'function') {
      this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion.addEventListener('change', this.syncPlayback);
      this.mobileViewport = matchMedia('(max-width: 768px)');
      this.mobile.set(this.mobileViewport.matches);
      this.mobileViewport.addEventListener('change', this.updateViewport);
    }
    this.loadAd();
  }

  private loadAd(): void {
    this.request?.unsubscribe();
    clearTimeout(this.expiryTimer);
    this.disconnect();
    this.observedEl = null;
    this.ad.set(null);
    this.videoStarted = false;
    this.videoCompleted = false;
    this.clicked = false;
    this.resetMedia();
    const request = this.selectedAd ? of([this.selectedAd]) :
      this.preview ? this.ads.list(this.placement, true) : this.ads.list(this.placement);
    this.loading.set(true);
    this.request = request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: list => {
        const ad = list[this.candidateIndex];
        if (ad && (!ad.ends_at || Date.parse(ad.ends_at) > Date.now())) {
          this.ad.set(ad);
          this.scheduleExpiry(ad);
        }
        this.loading.set(false);
      },
      error: () => this.ad.set(null),
    });
  }

  private scheduleExpiry(ad: Ad): void {
    if (this.ad() !== ad || this.preview || !ad.ends_at) return;
    const remaining = Date.parse(ad.ends_at) - Date.now();
    if (remaining <= 0) {
      if (!this.selectedAd && this.primaryBanner && !this.dataSaver.isActive()) this.loadAd();
      else {
        this.disconnect();
        this.ad.set(null);
        this.creativeFailed.emit(ad);
      }
      return;
    }
    this.expiryTimer = setTimeout(() => this.scheduleExpiry(ad), Math.min(remaining, 2_147_483_647));
  }

  private resetMedia(): void {
    this.unloadVideo();
    this.clearTimer();
    this.manualPause = false;
    this.manualPlay = false;
    this.autoplayRejected = false;
    this.videoPlaying.set(false);
    this.videoFrameReady.set(false);
    this.videoFailed.set(false);
    this.posterFailed.set(false);
    this.mobileFailed.set(false);
    this.rejectedUrl.set(null);
    this.loadedUrl.set(null);
  }

  private readonly syncPlayback = (): void => {
    const video = this.videoRef?.nativeElement;
    if (!video) return;
    if (!this.visible || this.preview || document.hidden || this.expired() || this.videoFailed() || this.dataSaver.isActive()) {
      this.manualPlay = false;
      video.pause();
      return;
    }
    if (!this.manualPlay && (!this.autoplay || this.manualPause || this.reducedMotion?.matches || this.autoplayRejected)) {
      video.pause();
      return;
    }
    const duration = this.ad()?.display_duration ?? 0;
    if (!video.ended && (!duration || video.currentTime < duration)) this.play(video);
  };

  private play(video: HTMLVideoElement): void {
    const source = this.creativeSource();
    if (!source || !video.paused || this.playAttempt) return;
    const ad = this.ad();
    video.muted = true;
    if (video.getAttribute('src') !== source) video.setAttribute('src', source);
    const attempt = {};
    this.playAttempt = attempt;
    void video.play().catch((error: unknown) => {
      if (this.playAttempt !== attempt || this.ad() !== ad || this.creativeSource() !== source) return;
      if (error instanceof DOMException && error.name === 'AbortError') return;
      this.autoplayRejected = true;
      this.manualPlay = false;
      if (error instanceof DOMException && error.name === 'NotSupportedError' && ad) this.onVideoError(ad);
    }).finally(() => { if (this.playAttempt === attempt) this.playAttempt = undefined; });
  }

  toggleVideo(video: HTMLVideoElement): void {
    if (this.preview || !this.visible || document.hidden || this.expired() || this.videoFailed()) return;
    if (!video.paused) {
      this.manualPause = true;
      this.manualPlay = false;
      video.pause();
      return;
    }
    this.manualPause = false;
    this.manualPlay = true;
    const duration = this.ad()?.display_duration ?? 0;
    if (video.ended || (duration && video.currentTime >= duration)) {
      video.currentTime = 0;
    }
    this.play(video);
  }

  onVideoReady(ad: Ad): void {
    if (this.ad() !== ad) return;
    this.videoFrameReady.set(true);
    this.onImageLoad(ad);
  }

  onVideoError(ad: Ad): void {
    if (this.ad() !== ad || this.videoFailed()) return;
    if (this.mobileSource()) {
      this.rejectCreative(ad);
      this.syncPlayback();
      return;
    }
    this.videoFailed.set(true);
    this.videoFrameReady.set(false);
    this.clearTimer();
    this.unloadVideo();
    if (!this.posterSource()) this.rejectCreative(ad);
  }

  onPosterError(ad: Ad): void {
    if (this.ad() !== ad) return;
    this.posterFailed.set(true);
    if (!this.videoFrameReady()) {
      this.loadedUrl.set(null);
      this.clearTimer();
    }
    if (this.videoFailed()) this.rejectCreative(ad);
  }

  onVideoStart(ad: Ad, video: HTMLVideoElement): void {
    if (this.ad() !== ad || this.preview || !this.visible || document.hidden || this.expired()) {
      video.pause();
      return;
    }
    this.ads.activateVideo(video);
    this.videoPlaying.set(true);
    if (!this.videoStarted) {
      this.videoStarted = true;
      this.ads.trackVideo(ad, 'video_start');
    }
    this.clearDuration();
    if (ad.display_duration) {
      this.durationTimer = setTimeout(() => video.pause(),
        Math.max(0, ad.display_duration - video.currentTime) * 1000);
    }
  }

  onVideoComplete(ad: Ad): void {
    if (this.ad() !== ad || this.preview || !this.videoStarted || this.videoCompleted) return;
    this.videoCompleted = true;
    this.ads.trackVideo(ad, 'video_complete');
    this.creativeEnded.emit(ad);
  }

  onVideoPause(): void {
    this.videoPlaying.set(false);
    this.clearDuration();
  }

  private clearDuration(): void {
    clearTimeout(this.durationTimer);
    this.durationTimer = undefined;
    const video = this.videoRef?.nativeElement;
    if (video?.paused) this.ads.releaseVideo(video);
  }

  private readonly onVisibilityChange = (): void => {
    this.clearTimer();
    const ad = this.ad();
    if (ad && this.expired()) {
      this.scheduleExpiry(ad);
      return;
    }
    this.syncPlayback();
    if (!document.hidden && this.visible && ad) this.scheduleImpression(ad);
  };

  safeTarget(value: string): string | null {
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? value : null;
    } catch {
      return null;
    }
  }

  ngAfterViewChecked(): void {
    const el = this.creativeRef?.nativeElement ?? null;
    if (el !== this.observedEl) this.observe(el);
  }

  ngOnDestroy(): void {
    this.disconnect();
    clearTimeout(this.expiryTimer);
    this.reducedMotion?.removeEventListener('change', this.syncPlayback);
    this.mobileViewport?.removeEventListener('change', this.updateViewport);
    this.unloadVideo();
  }

  /** Track the click, then let the link open target_url in a new tab. */
  onClick(ad: Ad): void {
    if (this.preview || this.clicked || !this.loadedUrl() || this.expired() || this.videoFailed()) return;
    this.clicked = true;
    if (ad.delivery_token) this.ads.trackClick(ad.id, ad.delivery_token);
    else this.ads.trackClick(ad.id);
  }

  private observe(el: HTMLElement | null): void {
    this.disconnect();
    this.observedEl = el;
    const ad = this.ad();
    if (!el || !ad || this.preview || typeof IntersectionObserver === 'undefined') return;

    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.zone.runOutsideAngular(() => {
      this.observer = new IntersectionObserver(entries => {
        this.visible = entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= AD_VISIBLE_RATIO);
        this.syncPlayback();
        if (this.visible) this.scheduleImpression(ad);
        else this.clearTimer();
      }, { threshold: [0, AD_VISIBLE_RATIO] });
      this.observer.observe(el);
    });
  }

  private scheduleImpression(ad: Ad): void {
    if (this.preview || !this.visible || document.hidden || this.visibleTimer || this.counted.has(ad.id) ||
        !this.loadedUrl() || this.videoFailed()) return;
    this.visibleTimer = setTimeout(() => {
      this.visibleTimer = null;
      if (!this.visible || document.hidden || this.ad() !== ad || this.expired()) return;
      this.counted.add(ad.id);
      if (ad.delivery_token) this.ads.trackImpression(ad.id, ad.delivery_token);
      else this.ads.trackImpression(ad.id);
    }, AD_VISIBLE_MS);
  }

  private clearTimer(): void {
    if (this.visibleTimer) { clearTimeout(this.visibleTimer); this.visibleTimer = null; }
  }

  private expired(): boolean {
    const end = this.ad()?.ends_at;
    return !!end && Date.parse(end) <= Date.now();
  }

  private unloadVideo(): void {
    const video = this.videoRef?.nativeElement;
    if (!video || !video.hasAttribute('src')) return;
    video.pause();
    this.ads.releaseVideo(video);
    video.removeAttribute('src');
    video.load();
    this.playAttempt = undefined;
  }

  private disconnect(): void {
    if (this.observedEl) document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.visible = false;
    this.clearTimer();
    this.clearDuration();
    const video = this.videoRef?.nativeElement;
    if (video) {
      video.pause();
      this.ads.releaseVideo(video);
    }
    this.observer?.disconnect();
    this.observer = null;
  }
}
