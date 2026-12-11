import { AdSlotComponent } from '../../shared/components/ad-slot/ad-slot.component';
import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MovieService } from '../../shared/services/movie.service';
import { DataSaverService } from '../../core/services/data-saver.service';
import { HeaderComponent } from '../../core/components/header/header.component';
import { FooterComponent } from '../../core/components/footer/footer.component';
import { SeoService } from '../../core/services/seo.service';
import { ProducerProfile } from '../../shared/models/movie-api.interface';
import { IVideoContent } from '../../shared/models/video-content.interface';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-producer-profile',
  standalone: true,
  imports: [AdSlotComponent, CommonModule, RouterLink, HeaderComponent, FooterComponent, TranslatePipe],
  templateUrl: './producer-profile.component.html',
  styleUrls: ['./producer-profile.component.scss']
})
export class ProducerProfileComponent implements OnInit {
  private readonly route        = inject(ActivatedRoute);
  private readonly movieService = inject(MovieService);
  private readonly seo          = inject(SeoService);
  private readonly dataSaver    = inject(DataSaverService);
  private readonly translate    = inject(TranslateService);
  private readonly featuredArtwork = signal<string | null>(null);

  producer    = signal<ProducerProfile | null>(null);
  movies      = signal<IVideoContent[]>([]);
  loading     = signal(true);
  error       = signal('');
  currentPage = signal(1);
  totalPages  = signal(1);
  totalMovies = signal(0);

  readonly backdropUrl = computed(() => this.dataSaver.isActive() ? null : this.featuredArtwork());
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
    this.route.params.subscribe(params => {
      const id = +params['id'];
      this.producer.set(null);
      this.movies.set([]);
      this.featuredArtwork.set(null);
      this.bioExpanded.set(false);
      this.loadPage(id, 1);
    });
  }

  loadPage(id: number, page: number) {
    this.loading.set(true);
    this.error.set('');
    this.movieService.getMoviesByProducer(id, page).subscribe({
      next: (res) => {
        if (page === 1) {
          this.featuredArtwork.set(res.results.find(movie => movie.backdrop_url)?.backdrop_url
            || res.results.find(movie => movie.thumbnail_url)?.thumbnail_url
            || null);
        }
        this.producer.set(res.producer);
        this.movies.set(res.results);
        this.totalPages.set(res.total_pages);
        this.totalMovies.set(res.total_results);
        this.currentPage.set(res.page);
        this.loading.set(false);
        this.seo.set({
          title: res.producer.name,
          description: res.producer.bio
            ?? this.translate.instant('producersPage.profile.seoDescription', { name: res.producer.name }),
          image: res.results[0]?.backdrop_url ?? undefined,
        });
      },
      error: () => {
        this.error.set('producersPage.profile.notFoundError');
        this.loading.set(false);
        if (!this.producer()) {
          this.seo.setTranslated({ titleKey: 'producersPage.profile.notFoundTitle', noIndex: true });
        }
      },
    });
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
