import {
  AfterViewChecked, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Input, NgZone, OnChanges, OnDestroy, SimpleChanges, Output, EventEmitter, PLATFORM_ID, ViewChild, inject, signal, computed, effect, isDevMode,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, of, Subscription } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { AdsService } from '../../../core/services/ads.service';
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
  readonly videoNear = signal(false);
  readonly videoPlaying = signal(false);
  private videoStarted = false;
  private manualPause = false;
  private manualPlay = false;
  private request?: Subscription;
  private visible = false;
  private durationTimer?: ReturnType<typeof setTimeout>;
  private reducedMotion?: MediaQueryList;
  private readonly rejectedUrl = signal<string | null>(null);
  readonly loadedUrl = signal<string | null>(null);
  readonly displayName = computed(() => {
    const name = (this.ad()?.advertiser_name || this.ad()?.name)?.trim();
    return name && !/^(https?:\/\/|www\.)/i.test(name) ? name : 'Ikigembe';
  });
  readonly creativeSource = computed(() => {
    const source = this.ad()?.creative_url?.trim();
    if (!source || source === this.rejectedUrl()) return null;
    return source;
  });
  readonly mediaLoading = computed(() => !!this.creativeSource() && this.loadedUrl() !== this.creativeSource());

  constructor() {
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
    if (!changes['placement'] && !changes['preview'] && !changes['selectedAd'] && !changes['candidateIndex']) {
      this.syncPlayback();
      return;
    }
    if (!isPlatformBrowser(this.platformId) || (this.dataSaver.isActive() && !this.preview)) return;
    if (!this.reducedMotion && typeof matchMedia === 'function') {
      this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion.addEventListener('change', this.syncPlayback);
    }
    this.request?.unsubscribe();
    this.disconnect();
    this.observedEl = null;
    this.ad.set(null);
    this.videoStarted = false;
    this.manualPause = false;
    this.manualPlay = false;
    this.videoPlaying.set(false);
    this.rejectedUrl.set(null);
    this.loadedUrl.set(null);
    this.videoNear.set(this.hero || this.preview);
    const request = this.selectedAd ? of([this.selectedAd]) :
      this.preview ? this.ads.list(this.placement, true) : this.ads.list(this.placement);
    this.loading.set(true);
    this.request = request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: list => {
        this.ad.set(list[this.candidateIndex] ?? null);
        this.loading.set(false);
      },
      error: () => this.ad.set(null),
    });
  }

  private readonly syncPlayback = (): void => {
    const video = this.videoRef?.nativeElement;
    if (!video) return;
    if (!this.visible || this.preview || document.hidden) {
      this.manualPlay = false;
      video.pause();
      return;
    }
    if (!this.manualPlay && (!this.autoplay || this.manualPause || this.reducedMotion?.matches)) {
      video.pause();
      return;
    }
    const duration = this.ad()?.display_duration ?? 0;
    if (!video.ended && (!duration || video.currentTime < duration)) {
      video.muted = true;
      void video.play().catch(() => {});
    }
  };

  toggleVideo(video: HTMLVideoElement): void {
    if (this.preview || !this.visible) return;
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
    video.muted = true;
    void video.play().catch(() => {});
  }

  onVideoReady(ad: Ad): void {
    this.onImageLoad(ad);
    this.syncPlayback();
  }

  onVideoStart(ad: Ad, video: HTMLVideoElement): void {
    if (this.preview || !this.visible || document.hidden) {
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
    if (!this.preview) this.ads.trackVideo(ad, 'video_complete');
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
    this.syncPlayback();
    const ad = this.ad();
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
    this.reducedMotion?.removeEventListener('change', this.syncPlayback);
    const video = this.videoRef?.nativeElement;
    if (video) this.ads.releaseVideo(video);
  }

  /** Track the click, then let the link open target_url in a new tab. */
  onClick(ad: Ad): void {
    if (this.preview) return;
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
        if (entries.some(entry => entry.isIntersecting)) this.videoNear.set(true);
        this.visible = entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= AD_VISIBLE_RATIO);
        this.syncPlayback();
        if (this.visible) this.scheduleImpression(ad);
        else this.clearTimer();
      }, { threshold: [0, AD_VISIBLE_RATIO] });
      this.observer.observe(el);
    });
  }

  private scheduleImpression(ad: Ad): void {
    if (this.preview || !this.visible || document.hidden || this.visibleTimer || this.counted.has(ad.id)) return;
    if (!this.loadedUrl() && (ad.delivery_token || ad.creative_type === 'video')) return;
    this.visibleTimer = setTimeout(() => {
      this.visibleTimer = null;
      if (!this.visible || document.hidden || this.ad() !== ad) return;
      this.counted.add(ad.id);
      if (ad.delivery_token) this.ads.trackImpression(ad.id, ad.delivery_token);
      else this.ads.trackImpression(ad.id);
    }, AD_VISIBLE_MS);
  }

  private clearTimer(): void {
    if (this.visibleTimer) { clearTimeout(this.visibleTimer); this.visibleTimer = null; }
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
