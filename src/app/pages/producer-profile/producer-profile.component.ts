import { ProfileAvatarComponent } from '../../shared/components/profile-avatar.component';
import { AdSlotComponent } from '../../shared/components/ad-slot/ad-slot.component';
import { Component, DestroyRef, OnInit, inject, signal, computed } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MovieService } from '../../shared/services/movie.service';
import { MovieCardComponent } from '../../shared/components/movie-card/movie-card.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { HeaderComponent } from '../../core/components/header/header.component';
import { FooterComponent } from '../../core/components/footer/footer.component';
import { DataSaverService } from '../../core/services/data-saver.service';
import { SeoService } from '../../core/services/seo.service';
import { ProducerProfile } from '../../shared/models/movie-api.interface';
import { IVideoContent } from '../../shared/models/video-content.interface';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-producer-profile',
  standalone: true,
  imports: [ProfileAvatarComponent, AdSlotComponent, RouterLink, HeaderComponent, FooterComponent, TranslatePipe, MovieCardComponent],
  templateUrl: './producer-profile.component.html',
  styleUrls: ['./producer-profile.component.scss']
})
export class ProducerProfileComponent implements OnInit {
  private readonly route        = inject(ActivatedRoute);
  private readonly movieService = inject(MovieService);
  private readonly seo          = inject(SeoService);
  private readonly translate    = inject(TranslateService);
  private readonly dataSaver    = inject(DataSaverService);

  private readonly destroyRef = inject(DestroyRef);
  private pageRequest?: Subscription;

  producer    = signal<ProducerProfile | null>(null);
  movies      = signal<IVideoContent[]>([]);
  loading     = signal(true);
  error       = signal<'missing' | 'load' | null>(null);
  currentPage = signal(1);
  requestedPage = signal(1);
  totalPages  = signal(1);
  totalMovies = signal(0);

  readonly coverUrl = computed(() => this.dataSaver.isActive() ? null : this.producer()?.cover_url);
  readonly bio = computed(() => this.producer()?.bio?.trim() ?? '');
  readonly initials = computed(() => {
    const words = this.producer()?.name.trim().split(/\s+/) ?? [];
    const first = Array.from(words[0] ?? '')[0] ?? '';
    const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : '';
    return (first + last).toLocaleUpperCase() || '?';
  });
  readonly bioExpanded = signal(false);
  readonly bioPreview = computed(() => {
    const bio = this.bio();
    if (bio.length <= 280) return bio;
    const prefix = bio.slice(0, 280);
    const wordEnd = prefix.search(/\s+\S*$/);
    return (wordEnd > 220 ? prefix.slice(0, wordEnd) : prefix.trimEnd()) + '…';
  });

  readonly skeletons = Array(8).fill(0);

  ngOnInit() {
    this.route.params.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const id = +params['id'];
      this.producer.set(null);
      this.movies.set([]);
      this.bioExpanded.set(false);
      this.loadPage(id, 1);
    });
  }

  loadPage(id: number, page: number) {
    this.requestedPage.set(page);
    this.loading.set(true);
    this.error.set(null);
    this.pageRequest?.unsubscribe();
    this.pageRequest = this.movieService.getMoviesByProducer(id, page)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (res) => {
        this.producer.set(res.producer);
        this.movies.set(res.results);
        this.totalPages.set(Math.max(1, res.total_pages));
        this.totalMovies.set(res.total_results);
        this.currentPage.set(res.page);
        this.loading.set(false);
        this.seo.set({
          title: res.producer.name,
          description: res.producer.bio
            ?? this.translate.instant('producersPage.profile.seoDescription', { name: res.producer.name }),
          image: res.producer.cover_url ?? undefined,
        });
      },
      error: (error) => {
        this.error.set(error.status === 404 ? 'missing' : 'load');
        this.loading.set(false);
        if (!this.producer() && this.error() === 'missing') {
          this.seo.setTranslated({ titleKey: 'producersPage.profile.notFoundTitle', noIndex: true });
        }
      },
    });
  }

  retry(): void {
    this.loadPage(Number(this.route.snapshot.paramMap.get('id')), this.requestedPage());
  }

  prevPage() {
    const id = this.producer()?.id;
    if (!id || this.currentPage() <= 1) return;
    this.loadPage(id, this.currentPage() - 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  nextPage() {
    const id = this.producer()?.id;
    if (!id || this.currentPage() >= this.totalPages()) return;
    this.loadPage(id, this.currentPage() + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

}
