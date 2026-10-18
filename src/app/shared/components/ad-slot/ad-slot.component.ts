import {
  AfterViewChecked, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Input, NgZone, OnDestroy, OnInit, PLATFORM_ID, ViewChild, inject, signal, computed, effect, isDevMode,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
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
export class AdSlotComponent implements OnInit, AfterViewChecked, OnDestroy {
  @Input({ required: true }) placement!: AdPlacement;

  @ViewChild('creative') creativeRef?: ElementRef<HTMLElement>;

  private readonly ads = inject(AdsService);
  private readonly dataSaver = inject(DataSaverService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  ad = signal<Ad | null>(null);
  readonly loading = signal(false);
  private readonly rejectedUrl = signal<string | null>(null);
  readonly loadedUrl = signal<string | null>(null);
  readonly displayName = computed(() => {
    const name = this.ad()?.name?.trim();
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
    this.loadedUrl.set(ad.creative_url?.trim() ?? null);
  }

  rejectCreative(ad: Ad): void {
    if (this.ad() === ad) {
      this.loadedUrl.set(null);
      this.rejectedUrl.set(ad.creative_url?.trim() ?? null);
    }
  }

  private observer: IntersectionObserver | null = null;
  private observedEl: HTMLElement | null = null;
  private visibleTimer: ReturnType<typeof setTimeout> | null = null;
  /** Ads already counted during this page view. */
  private readonly counted = new Set<number>();

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId) || this.dataSaver.isActive()) return;
    this.loading.set(true);
    this.ads.list(this.placement).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({ next: list => {
      const first = list[0] ?? null;
      this.rejectedUrl.set(null);
      this.loadedUrl.set(null);
      this.ad.set(first);
      this.loading.set(false);
    }, error: () => { this.ad.set(null); } });
  }

  ngAfterViewChecked(): void {
    const el = this.creativeRef?.nativeElement ?? null;
    if (el !== this.observedEl) this.observe(el);
  }

  ngOnDestroy(): void {
    this.disconnect();
  }

  /** Track the click, then let the link open target_url in a new tab. */
  onClick(ad: Ad): void {
    this.ads.trackClick(ad.id);
  }

  private observe(el: HTMLElement | null): void {
    this.disconnect();
    this.observedEl = el;
    const ad = this.ad();
    if (!el || !ad || this.counted.has(ad.id) || typeof IntersectionObserver === 'undefined') return;

    this.zone.runOutsideAngular(() => {
      this.observer = new IntersectionObserver(entries => {
        const visible = entries.some(e => e.isIntersecting && e.intersectionRatio >= AD_VISIBLE_RATIO);
        if (visible && !this.visibleTimer) {
          this.visibleTimer = setTimeout(() => this.countImpression(ad), AD_VISIBLE_MS);
        } else if (!visible) {
          this.clearTimer();
        }
      }, { threshold: [0, AD_VISIBLE_RATIO] });
      this.observer.observe(el);
    });
  }

  private countImpression(ad: Ad): void {
    this.visibleTimer = null;
    if (this.counted.has(ad.id)) return;
    this.counted.add(ad.id);
    this.ads.trackImpression(ad.id);
    this.observer?.disconnect();
    this.observer = null;
  }

  private clearTimer(): void {
    if (this.visibleTimer) { clearTimeout(this.visibleTimer); this.visibleTimer = null; }
  }

  private disconnect(): void {
    this.clearTimer();
    this.observer?.disconnect();
    this.observer = null;
  }
}
