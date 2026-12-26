import { Component, DestroyRef, OnDestroy, OnInit, afterNextRender, computed, effect, inject, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, catchError, merge, of, tap, Subscription } from 'rxjs';
import { HeaderComponent } from '../../core/components/header/header.component';
import { FooterComponent } from '../../core/components/footer/footer.component';
import { BannerComponent } from '../../core/components/banner/banner.component';
import { AdSlotComponent } from '../../shared/components/ad-slot/ad-slot.component';
import { MovieCarouselComponent } from '../../shared/components/movie-carousel/movie-carousel.component';
import { MovieService } from '../../shared/services/movie.service';
import { AuthService } from '../../core/services/auth.service';
import { SeoService } from '../../core/services/seo.service';
import { AdsService } from '../../core/services/ads.service';
import { DataSaverService } from '../../core/services/data-saver.service';
import { Ad, AdPlacement } from '../../shared/models/cms.interface';
import { HomepageService } from '../../core/services/homepage.service';
import { IVideoContent } from '../../shared/models/video-content.interface';
import { CatalogPage } from '../../shared/models/movie-api.interface';
import {
  HOME_SECTION_LABELS, HomeSection, HomeSectionKey, HomepageView, defaultHomepageView, heroSettings, isInternalHomeLink,
  isSafeHomeLink,
} from '../../shared/models/homepage.interface';

const EMPTY: CatalogPage = { page: 1, page_size: 0, total_results: 0, total_pages: 0, sort: 'newest', results: [] };

/** Sections that only make sense for people who aren't signed in yet. */
const GUEST_ONLY: ReadonlySet<HomeSectionKey> = new Set<HomeSectionKey>(['why', 'join_cta']);

/**
 * Public home page (signed in or not). Guests: the pitch over the featured film's backdrop, then the sections
 * in the order the admin published (`GET /api/homepage/`; today's layout when nothing is published or the
 * request fails). Signed-in viewers get the featured film banner and the same sections. Every list comes from
 * the release-aware catalog API.
 *
 * `preview` renders an admin draft instead of the published configuration (admin home page editor): no
 * header/footer or SEO. Sponsor eligibility is previewed through the admin API.
 */
@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe, HeaderComponent, FooterComponent, BannerComponent,
    AdSlotComponent, MovieCarouselComponent],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent implements OnInit, OnDestroy {
  private readonly movies = inject(MovieService);
  private readonly seo = inject(SeoService);
  private readonly homepage = inject(HomepageService);
  private readonly ads = inject(AdsService);
  private readonly dataSaver = inject(DataSaverService);
  readonly auth = inject(AuthService);

  /** Admin preview: render this draft instead of the published configuration. */
  readonly preview = input<HomepageView | null>(null);
  /** Admin preview: show the page as a guest (true) or as a signed-in viewer (false). */
  readonly previewAsGuest = input(true);

  private requests?: Subscription;
  loading = signal(true);
  failed = signal(false);
  /** The automatic featured film (`/movies/featured/`), used when no film is configured. */
  featured = signal<IVideoContent | null>(null);
  latest = signal<IVideoContent[]>([]);
  comingSoon = signal<IVideoContent[]>([]);
  popular = signal<IVideoContent[]>([]);
  genres = signal<{ name: string; count: number }[]>([]);
  /** The published configuration (defaults until loaded or on error). */
  readonly config = signal<HomepageView>(defaultHomepageView());
  private readonly configResolved = signal(false);
  readonly adsReady = computed(() => this.isPreview() || this.configResolved());

  readonly labels = HOME_SECTION_LABELS;

  readonly isPreview = computed(() => this.preview() !== null);
  readonly view = computed<HomepageView>(() => this.preview() ?? this.config());
  readonly guest = computed(() => (this.isPreview() ? this.previewAsGuest() : !this.auth.isLoggedIn()));

  readonly hero = computed(() => heroSettings(this.view()));
  readonly heroAd = signal<Ad | null>(null);
  readonly heroAdReady = signal(false);
  private readonly motionAllowed = signal(false);
  private readonly tabVisible = signal(false);
  private readonly heroStep = signal(0);
  private readonly failedHeroAd = signal(false);
  private readonly heroAdDue = computed(() => {
    const { hero_mode, hero_ad_frequency } = this.hero();
    return hero_mode === 'advertisement' ||
      (hero_mode === 'rotation' && this.heroStep() % (hero_ad_frequency + 1) === hero_ad_frequency);
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;
      const updateMotion = () => this.motionAllowed.set(!motion?.matches);
      const updateVisibility = () => this.tabVisible.set(!document.hidden);
      updateMotion();
      updateVisibility();
      motion?.addEventListener('change', updateMotion);
      document.addEventListener('visibilitychange', updateVisibility);
      destroyRef.onDestroy(() => {
        motion?.removeEventListener('change', updateMotion);
        document.removeEventListener('visibilitychange', updateVisibility);
      });
    });

    effect(onCleanup => {
      const step = this.heroStep();
      const preview = this.isPreview();
      if ((!preview && !this.configResolved()) || !this.tabVisible() || !this.heroAdDue() ||
          (!preview && this.dataSaver.isActive())) return;
      const request = this.ads.list('home_hero', preview).subscribe(list => {
        if (this.heroStep() !== step) return;
        const ad = list.find(item => item.creative_url) ?? null;
        this.heroAd.set(ad);
        this.failedHeroAd.set(!ad);
      });
      onCleanup(() => {
        request.unsubscribe();
        this.heroAd.set(null);
        this.heroAdReady.set(false);
        this.failedHeroAd.set(false);
      });
    });

    effect(onCleanup => {
      const settings = this.hero();
      const ad = this.heroAd();
      const ready = this.heroAdReady();
      const failed = this.failedHeroAd();
      this.heroStep();
      if (!this.tabVisible() || settings.hero_mode !== 'rotation' || !settings.hero_autoplay || !this.motionAllowed()) return;
      const seconds = this.heroAdDue()
        ? (ready ? Math.min(settings.hero_ad_duration, ad?.display_duration || settings.hero_ad_duration) : failed ? 1 : 8)
        : settings.hero_interval;
      const timeout = setTimeout(() => this.nextHero(), seconds * 1000);
      onCleanup(() => clearTimeout(timeout));
    });
  }

  nextHero(): void {
    this.heroStep.update(step => step + 1);
  }

  heroMediaReady(ad: Ad): void {
    if (this.heroAd() === ad) this.heroAdReady.set(true);
  }

  heroMediaFailed(ad: Ad): void {
    if (this.heroAd() !== ad) return;
    this.heroAd.set(null);
    this.heroAdReady.set(false);
    this.failedHeroAd.set(true);
  }

  readonly rotationFilms = computed(() => {
    const primary = this.view().featured ?? this.featured();
    const candidates = [...(primary ? [primary] : []), ...this.latest()];
    return candidates.filter((film, index) => candidates.findIndex(item => item.id === film.id) === index);
  });

  /** The configured film when it is still listed, else the automatic one. */
  readonly heroFilm = computed<IVideoContent | null>(() => {
    const films = this.rotationFilms();
    if (this.hero().hero_mode !== 'rotation') return this.view().featured ?? this.featured();
    const frequency = this.hero().hero_ad_frequency;
    const step = this.heroStep();
    const movieIndex = step - Math.floor(step / (frequency + 1)) - Number(this.heroAdDue());
    return films[Math.max(0, movieIndex) % films.length] ?? null;
  });
  readonly guestTrailer = computed(() => this.hero().hero_mode === 'rotation' && !this.heroAdReady() &&
    this.hero().hero_autoplay && this.tabVisible() && this.motionAllowed() && !this.dataSaver.isActive()
    ? this.heroFilm()?.trailer_url : null);
  readonly heroComingSoon = computed(() => this.heroFilm()?.release_state === 'coming_soon');
  readonly heroBackground = computed(() => {
    const film = this.heroFilm();
    return this.view().hero_image_url || film?.backdrop_url || film?.thumbnail_url || null;
  });

  /** The admin's button, when it has both a label and an allowed link. */
  readonly customCta = computed(() => {
    const { cta_label, cta_link } = this.view();
    if (!cta_label || !isSafeHomeLink(cta_link)) return null;
    return { label: cta_label, link: cta_link, internal: isInternalHomeLink(cta_link) };
  });

  readonly visibleSections = computed<HomeSection[]>(() => {
    const adsReady = this.adsReady();
    let hasBanner = false;
    return this.view().sections.filter(s => {
      if (!s.visible || (!this.guest() && GUEST_ONLY.has(s.key))) return false;
      if (s.key.startsWith('ad_') && s.key !== 'ad_home_banner' && !adsReady) return false;
      if (s.key === 'ad_home_hero' && ['rotation', 'advertisement'].includes(this.hero().hero_mode)) return false;
      if (s.key !== 'ad_home_banner' && s.placement !== 'home_banner') return true;
      if (hasBanner) return false;
      hasBanner = true;
      return true;
    });
  });

  slotIndex(section: HomeSection, placement: AdPlacement): number {
    let index = 0;
    for (const prior of this.visibleSections()) {
      if (prior.key === section.key) break;
      const adPlacement = prior.key === 'ad_home_hero' ? 'home_hero'
        : prior.key === 'ad_home_banner' ? 'home_banner' : prior.placement;
      if (adPlacement === placement) index++;
    }
    return index;
  }

  /** Only claims the platform keeps: pay per film, Mobile Money, free trailers, producers paid per view. */
  readonly whyPoints = [
    { title: 'home.why.payPerFilm.title', text: 'home.why.payPerFilm.text' },
    { title: 'home.why.mobileMoney.title', text: 'home.why.mobileMoney.text' },
    { title: 'home.why.trailers.title', text: 'home.why.trailers.text' },
    { title: 'home.why.filmmakers.title', text: 'home.why.filmmakers.text' },
  ];

  ngOnInit(): void {
    if (!this.isPreview()) {
      this.seo.setTranslated({ titleKey: 'home.seoTitle', descriptionKey: 'home.seoDescription' });
    }
    this.load();
  }

  load(): void {
    this.requests?.unsubscribe();
    this.loading.set(true);
    this.failed.set(false);
    let errors = 0;
    const page = (req: Observable<CatalogPage>) => req.pipe(catchError(() => { errors++; return of(EMPTY); }));
    this.requests = merge(
      this.movies.getFeatured().pipe(
        catchError(() => { errors++; return of({ result: null }); }),
        tap(({ result }) => this.featured.set(result)),
      ),
      page(this.movies.getCatalog({ sort: 'newest', page_size: 12 }))
        .pipe(tap(({ results }) => this.latest.set(results))),
      page(this.movies.getCatalog({ availability: 'coming_soon', page_size: 12 }))
        .pipe(tap(({ results }) => this.comingSoon.set(results))),
      page(this.movies.getCatalog({ sort: 'most_watched', page_size: 12 }))
        .pipe(tap(({ results }) => this.popular.set(results))),
      this.movies.getGenres().pipe(
        catchError(() => of({ results: [], languages: [] })),
        tap(({ results }) => this.genres.set(results.filter(g => g.count > 0).slice(0, 12))),
      ),
      this.isPreview() ? of(null) : this.homepage.getPublished()
        .pipe(tap(config => {
          if (config) this.config.set(config);
          this.configResolved.set(true);
        })),
    ).subscribe({ complete: () => {
      this.failed.set(errors === 4);
      this.loading.set(false);
    } });
  }

  ngOnDestroy(): void {
    this.requests?.unsubscribe();
  }

  get isEmpty(): boolean {
    return !this.heroFilm() && !this.latest().length && !this.comingSoon().length;
  }
}
