import { Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActorMarketplaceService } from '../../shared/services/actor-marketplace.service';
import { CastingCall } from '../../shared/models/marketplace.interface';
import { castingIsOpen, castingReference } from '../../shared/utils/marketplace-status';

@Component({
  selector: 'app-browse-casting',
  standalone: true,
  imports: [DatePipe, RouterLink, TranslatePipe],
  template: `
    <section class="casting" aria-labelledby="browse-casting-title">
      <div class="casting__header">
        <h2 id="browse-casting-title">{{ title() || ('home.castingPosters.title' | translate) }}</h2>
        <a routerLink="/casting">{{ 'home.castingPosters.viewAll' | translate }} <span aria-hidden="true">→</span></a>
      </div>
      @if (loading()) {
        <div class="casting__grid" role="status" [attr.aria-label]="'marketplace.common.loading' | translate">
          @for (n of [1, 2, 3, 4]; track n) { <div class="casting__skeleton" aria-hidden="true"></div> }
        </div>
      } @else if (failed()) {
        <div class="casting__empty" role="status">
          <p>{{ 'home.castingPosters.error' | translate }}</p>
          <button type="button" (click)="load()">{{ 'marketplace.common.retry' | translate }}</button>
        </div>
      } @else if (calls().length) {
        <div class="casting__grid">
          @for (call of calls(); track call.id) {
            <a class="casting__card" [routerLink]="['/casting', call.id]"
               [attr.aria-label]="('home.castingPosters.apply' | translate) + ': ' + reference(call)">
              <div class="casting__media">
                @if (call.poster_url && !brokenPosters().has(call.id)) {
                  <img [src]="call.poster_url" [alt]="('marketplace.postCasting.posterTitle' | translate) + ' · ' + reference(call)" loading="lazy" (error)="posterFailed(call.id)" />
                } @else {
                  <div class="casting__placeholder" aria-hidden="true"><span>◈</span></div>
                }
              </div>
              <div class="casting__content">
                <p><strong>{{ reference(call) }}</strong>
                  @if (call.producer_name || call.studio_name) { · {{ call.producer_name || call.studio_name }} }
                </p>
                <p class="casting__deadline">{{ 'marketplace.casting.deadline' | translate }}
                  <time [attr.datetime]="call.deadline_at">{{ call.deadline_at | date:'mediumDate':'+0200' }}</time>
                </p>
                <div class="casting__reveal">
                  @if (call.title && call.title !== reference(call)) { <strong>{{ call.title }}</strong> }
                  @if (call.description) { <p class="casting__description">{{ call.description }}</p> }
                  <span class="casting__action">{{ 'home.castingPosters.apply' | translate }} <span aria-hidden="true">→</span></span>
                </div>
              </div>
            </a>
          }
        </div>
      } @else {
        <p class="casting__empty">{{ 'home.castingPosters.empty' | translate }}</p>
      }
    </section>
  `,
  styleUrl: './browse-casting.component.scss',
})
export class BrowseCastingComponent implements OnInit {
  readonly reference = castingReference;
  readonly title = input('');
  private readonly marketplace = inject(ActorMarketplaceService);
  private readonly destroy = inject(DestroyRef);
  readonly calls = signal<CastingCall[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly brokenPosters = signal<ReadonlySet<number>>(new Set());

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.marketplace.getCastingCalls(1, undefined, undefined, undefined, undefined, 'open').pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: page => {
        this.calls.set(page.results.filter(call => call.is_open ?? castingIsOpen(call))
          .sort((a, b) => Date.parse(b.published_at || b.created_at) - Date.parse(a.published_at || a.created_at)).slice(0, 4));
        this.loading.set(false);
      },
      error: () => { this.failed.set(true); this.loading.set(false); },
    });
  }

  posterFailed(id: number): void {
    this.brokenPosters.update(ids => new Set([...ids, id]));
  }
}
