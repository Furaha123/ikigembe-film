import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Component, OnInit, DestroyRef, inject } from '@angular/core';
import { SeoService } from '../../core/services/seo.service';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { merge, of, catchError, tap, Observable } from 'rxjs';
import { BannerComponent } from '../../core/components/banner/banner.component';
import { AdSlotComponent } from '../../shared/components/ad-slot/ad-slot.component';
import { FooterComponent } from '../../core/components/footer/footer.component';
import { HeaderComponent } from '../../core/components/header/header.component';
import { MovieService } from '../../shared/services/movie.service';
import { MovieCarouselComponent } from "../../shared/components/movie-carousel/movie-carousel.component";
import { IVideoContent } from '../../shared/models/video-content.interface';
import { AuthService } from '../../shared/services/auth.service';
import { BrowseCastingComponent } from './browse-casting.component';

@Component({
  selector: 'app-browse',
  standalone: true,
  imports: [CommonModule, HeaderComponent, BannerComponent, MovieCarouselComponent, FooterComponent, AdSlotComponent, TranslatePipe, BrowseCastingComponent],
  templateUrl: './browse.component.html',
  styleUrls: ['./browse.component.scss']
})
export class BrowseComponent implements OnInit {
  auth = inject(AuthService);
  movieService = inject(MovieService);
  private seo = inject(SeoService);
  userProfileImg = '';

  bannerTitle = '';
  bannerOverview = '';
  bannerTrailerUrl = '';
  bannerBackdropUrl = '';
  bannerId: number | null = null;
  bannerReleaseDate = '';
  bannerDuration = 0;
  bannerRating = 0;

  movies: IVideoContent[] = [];
  popularMovies: IVideoContent[] = [];
  nowPlayingMovies: IVideoContent[] = [];
  upcomingMovies: IVideoContent[] = [];
  isLoading = true;

  get isEmpty(): boolean {
    return !this.isLoading &&
      !this.movies.length &&
      !this.popularMovies.length &&
      !this.nowPlayingMovies.length &&
      !this.upcomingMovies.length;
  }

  private readonly destroyRef = inject(DestroyRef);
  private bannerSourceLoaded = false;

  ngOnInit(): void {
    this.seo.setTranslated({ titleKey: 'browse.seoTitle', descriptionKey: 'browse.seoDescription', noIndex: true });
    const row = (
      request: Observable<{ results: IVideoContent[] }>,
      render: (films: IVideoContent[]) => void,
    ) => request.pipe(catchError(() => of({ results: [] })), tap(({ results }) => render(results)));

    merge(
      row(this.movieService.getMovies(), films => {
        this.movies = films;
        if (this.bannerSourceLoaded && !this.bannerId) this.pickRandomBanner();
      }),
      row(this.movieService.getNowPlayingMovies(), films => {
        this.nowPlayingMovies = films;
        this.bannerSourceLoaded = true;
        this.pickRandomBanner();
      }),
      row(this.movieService.getPopularMovies(), films => { this.popularMovies = films; }),
      row(this.movieService.getUpcomingMovies(), films => { this.upcomingMovies = films; }),
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ complete: () => { this.isLoading = false; } });
  }

  private pickRandomBanner() {
    const pool = this.nowPlayingMovies.length ? this.nowPlayingMovies : this.movies;
    if (!pool.length) return;

    // Priority 1 — admin-pinned movies that also have a backdrop (editorial control).
    // Priority 2 — any movie with a proper wide backdrop (quality gate).
    // Priority 3 — anything (last resort so the hero never stays blank).
    const featured     = pool.filter(m => m.is_featured && m.backdrop_url);
    const withBackdrop = pool.filter(m => !!m.backdrop_url);
    const candidates   = featured.length ? featured : withBackdrop.length ? withBackdrop : pool;

    const movie = candidates[Math.floor(Math.random() * candidates.length)];
    this.bannerId = movie.id;
    this.bannerTitle = movie.title || movie.name || '';
    this.bannerOverview = movie.overview;
    this.bannerTrailerUrl = movie.trailer_url || '';
    this.bannerBackdropUrl = movie.backdrop_url || movie.thumbnail_url || '';
    this.bannerReleaseDate = movie.release_date || '';
    this.bannerDuration = movie.duration_minutes || 0;
    this.bannerRating = movie.rating || 0;
  }

  signOut() {
    this.auth.signOut();
  }
}
