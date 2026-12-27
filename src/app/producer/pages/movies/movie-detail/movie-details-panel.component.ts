import { Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ProducerMovieDetail } from '../../../services/producer.service';
import { MoviePosterComponent } from '../../../../shared/components/movie-poster/movie-poster.component';
import { formatMetric, formatReportDate, kigaliToday } from './analytics-report';

@Component({
  selector: 'app-movie-details-panel',
  imports: [TranslatePipe, MoviePosterComponent],
  template: `
    <section class="details">
      <div class="poster"><app-movie-poster [src]="movie().thumbnail_url" /></div>
      <div class="information">
        <section>
          <h2>{{ 'movieDetail.fieldOverview' | translate }}</h2>
          <p class="overview">{{ movie().overview || ('producerReport.unavailable' | translate) }}</p>
        </section>
        @if (cast().length) {
          <section>
            <h2>{{ 'movieDetail.fieldCast' | translate }}</h2>
            <ul class="names">
              @for (name of cast(); track $index) { <li>{{ name }}</li> }
            </ul>
          </section>
        }
        <dl>
          @if (genres().length) {
            <div><dt>{{ 'movieDetail.fieldGenres' | translate }}</dt>
              <dd><ul class="genres">
                @for (genre of genres(); track $index) { <li>{{ genre }}</li> }
              </ul></dd>
            </div>
          }
          @if (movie().producer) {
            <div><dt>{{ 'movieDetail.fieldProducer' | translate }}</dt><dd>{{ movie().producer }}</dd></div>
          }
          <div><dt>{{ 'movieDetail.metaPrice' | translate }}</dt><dd>{{ price() }}</dd></div>
          <div><dt>{{ 'producerReport.playbackStatus' | translate }}</dt>
            <dd>{{ ('producerReport.video.' + movie().hls_status) | translate }}</dd>
          </div>
          <div><dt>{{ 'movieDetail.metaReleaseDate' | translate }}</dt>
            <dd>{{ date(movie().release_date) ?? ('producerReport.unavailable' | translate) }}</dd>
          </div>
          <div><dt>{{ 'movieDetail.metaUploaded' | translate }}</dt>
            <dd>{{ date(movie().created_at) ?? ('producerReport.unavailable' | translate) }}</dd>
          </div>
          <div><dt>{{ 'movieDetail.metaLastUpdated' | translate }}</dt>
            <dd>{{ date(movie().updated_at) ?? ('producerReport.unavailable' | translate) }}</dd>
          </div>
        </dl>
      </div>
    </section>
  `,
  styles: `
    .details { display:grid; grid-template-columns:minmax(9rem, 16rem) minmax(0, 1fr);
      align-items:start; gap:clamp(1rem, 4vw, 3rem); }
    .poster { position:relative; width:100%; aspect-ratio:2/3; overflow:hidden; border-radius:.65rem;
      border:1px solid #393939; --movie-poster-background:#171717; --movie-poster-icon-color:var(--ik-text-muted); }
    .information { display:grid; gap:1.25rem; overflow-wrap:anywhere; }
    h2, p, dl, ul, dd { margin:0; }
    h2 { font-size:1.05rem; margin-bottom:.5rem; }
    .overview { max-width:70ch; line-height:1.65; white-space:pre-line; }
    dl { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%, 11rem),1fr));
      gap:1rem; border-top:1px solid #393939; padding-top:1rem; }
    dt { color:var(--ik-text-muted); font-size:.875rem; margin-bottom:.3rem; }
    ul { display:flex; flex-wrap:wrap; list-style:none; padding:0; gap:.4rem .85rem; }
    .names li { border-bottom:1px solid #393939; padding-bottom:.15rem; }
    .genres li { border:1px solid #555; border-radius:1rem; padding:.16rem .55rem; font-size:.875rem; }
    @container movie-management (max-width: 34rem) {
      .details { grid-template-columns:1fr; }
      .poster { max-width:13rem; }
    }
  `,
})
export class MovieDetailsPanelComponent {
  readonly movie = input.required<ProducerMovieDetail>();
  private readonly translate = inject(TranslateService);
  private readonly language = toSignal(this.translate.onLangChange);
  readonly locale = computed(() => this.language()?.lang ?? this.translate.getCurrentLang() ?? 'en');
  readonly price = computed(() => formatMetric(this.movie().price, 'revenue', this.locale()));
  readonly cast = computed(() => this.names(this.movie().cast));
  readonly genres = computed(() => this.names(this.movie().genres));

  private names(value: string | string[] | null): string[] {
    return (Array.isArray(value) ? value : (value ?? '').split(',')).map(item => item.trim()).filter(Boolean);
  }

  date(value: string): string | null {
    if (!value || !Number.isFinite(Date.parse(value))) return null;
    const canonical = value.length === 10 ? value : kigaliToday(new Date(value));
    return formatReportDate(canonical, this.locale());
  }
}
