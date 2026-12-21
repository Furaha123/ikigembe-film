import { MoviePosterComponent } from '../../shared/components/movie-poster/movie-poster.component';
import { AdSlotComponent } from '../../shared/components/ad-slot/ad-slot.component';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Subject, catchError, of, startWith, switchMap, tap } from 'rxjs';
import { HeaderComponent } from '../../core/components/header/header.component';
import { FooterComponent } from '../../core/components/footer/footer.component';
import { SeoService } from '../../core/services/seo.service';
import { MovieService } from '../../shared/services/movie.service';
import {
  CatalogAvailability, CatalogFilters, CatalogPage, CatalogSort, GenresResponse,
} from '../../shared/models/movie-api.interface';

const SORTS: CatalogSort[] = ['newest', 'most_watched', 'title'];
const AVAILABILITY: CatalogAvailability[] = ['released', 'coming_soon', 'all'];
const PAGE_SIZE = 12;

/** Reads the catalog filters from the URL (invalid values are dropped). */
export function catalogFiltersFromParams(params: ParamMap): CatalogFilters {
  const sort = (params.get('sort') ?? params.get('ordering')) as CatalogSort | null;
  const availability = (params.get('availability') ?? params.get('show')) as CatalogAvailability | null;
  const year = Number(params.get('year'));
  const page = Number(params.get('page'));
  return {
    q: (params.get('q') ?? params.get('search') ?? '').trim().slice(0, 100),
    genre: params.get('genre') ?? '',
    language: params.get('language') ?? '',
    year: Number.isInteger(year) && year > 1900 && year < 3000 ? year : null,
    availability: availability && AVAILABILITY.includes(availability) ? availability : 'released',
    sort: sort && SORTS.includes(sort) ? sort : 'newest',
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

/** Public catalog: search, genre / language / year filters, sort, server-side pages — all kept in the URL. */
@Component({
  selector: 'app-films',
  standalone: true,
  imports: [MoviePosterComponent, AdSlotComponent, CommonModule, FormsModule, RouterLink, TranslatePipe, HeaderComponent, FooterComponent],
  templateUrl: './films.component.html',
  styleUrl: './films.component.scss',
})
export class FilmsComponent implements OnInit {
  private readonly movies = inject(MovieService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly retry = new Subject<void>();
  private applied: CatalogFilters = {};

  readonly sorts = SORTS;
  readonly availabilities = AVAILABILITY;
  readonly placeholders = Array.from({ length: PAGE_SIZE }, (_, index) => index);
  readonly years = Array.from({ length: 30 }, (_, i) => new Date().getFullYear() + 1 - i);

  filters: CatalogFilters = {};
  data = signal<CatalogPage | null>(null);
  facets = signal<GenresResponse | null>(null);
  loading = signal(true);
  failed = signal(false);

  ngOnInit(): void {
    this.seo.setTranslated({ titleKey: 'films.seoTitle', descriptionKey: 'films.seoDescription' });
    this.movies.getGenres().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: genres => this.facets.set(genres),
      error: () => this.facets.set(null),
    });
    this.route.queryParamMap.pipe(
      switchMap(params => {
        const filters = catalogFiltersFromParams(params);
        this.filters = { ...filters };
        this.applied = filters;
        return this.retry.pipe(
          startWith(undefined),
          tap(() => {
            this.loading.set(true);
            this.failed.set(false);
          }),
          switchMap(() => this.movies.getCatalog({ ...filters, page_size: PAGE_SIZE }).pipe(
            catchError(() => of(null)),
          )),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(page => {
      this.data.set(page);
      this.failed.set(page === null);
      this.loading.set(false);
      if (page && page.page !== this.applied.page) {
        this.navigate({ ...this.applied, page: page.page }, true);
      }
    });
  }

  load(): void {
    this.retry.next();
  }

  apply(): void {
    this.navigate({ ...this.filters, q: this.filters.q?.trim(), page: 1 });
  }

  goToPage(page: number): void {
    if (!this.loading() && page >= 1 && page <= (this.data()?.total_pages ?? 0)) {
      this.navigate({ ...this.applied, page });
    }
  }

  private navigate(filters: CatalogFilters, replaceUrl = false): void {
    const defaults: Record<string, unknown> = { availability: 'released', sort: 'newest', page: 1 };
    const queryParams: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(filters)) {
      queryParams[k] = v === '' || v === null || v === undefined || defaults[k] === v ? null : String(v);
    }
    void this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl });
  }

  clear(): void {
    this.filters = { q: '', genre: '', language: '', year: null, availability: 'released', sort: 'newest' };
    this.apply();
  }

  get hasFilters(): boolean {
    return this.hasCriteria(this.filters);
  }

  get hasAppliedFilters(): boolean {
    return this.hasCriteria(this.applied);
  }

  private hasCriteria(f: CatalogFilters): boolean {
    return !!(f.q || f.genre || f.language || f.year ||
      (f.availability && f.availability !== 'released') || (f.sort && f.sort !== 'newest'));
  }
}
