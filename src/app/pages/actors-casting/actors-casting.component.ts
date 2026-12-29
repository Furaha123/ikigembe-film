import { AdSlotComponent } from '../../shared/components/ad-slot/ad-slot.component';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { HeaderComponent } from '../../core/components/header/header.component';
import { FooterComponent } from '../../core/components/footer/footer.component';
import { AuthService } from '../../core/services/auth.service';
import { MarketplaceAccessService } from '../../core/access/marketplace-access.service';
import { marketplaceFeature } from '../../core/access/marketplace-access';
import { RETURN_URL_PARAM } from '../../shared/utils/safe-redirect';

/**
 * Entry to the casting marketplace: browse announcements, or show your talent.
 * Public and request-free; the chosen page's guards handle sign-in and roles.
 * Choosing a path never changes the account's role.
 */
@Component({
  selector: 'app-actors-casting',
  standalone: true,
  imports: [AdSlotComponent, RouterLink, TranslatePipe, HeaderComponent, FooterComponent],
  styleUrls: ['../../shared/styles/marketplace-page.scss', './actors-casting.component.scss'],
  template: `
    <app-header #header [userImg]="''" />

    <main class="mk-page casting-hub">
      <header class="casting-hero">
        <h1>{{ 'home.actorsCasting.title' | translate }}</h1>
        <p>{{ 'home.actorsCasting.text' | translate }}</p>
      </header>

      @if (access.inactiveNotice(); as notice) {
        <p class="mk-banner" role="status">{{ 'marketplace.access.' + notice | translate }}</p>
      }

      <div class="casting-paths">
        @if (showActorPaths()) {
          <article class="casting-path casting-path--featured">
            <span class="casting-icon" aria-hidden="true"><i class="casting-icon__search"></i></span>
            <h2>{{ 'marketplace.hub.browseTitle' | translate }}</h2>
            <p>{{ 'marketplace.hub.browseText' | translate }}</p>
            <div class="casting-path__actions">
              <a routerLink="/casting" class="mk-btn">
                {{ 'marketplace.hub.browseAction' | translate }} <span aria-hidden="true">→</span>
              </a>
            </div>
          </article>

          <article class="casting-path">
            <span class="casting-icon" aria-hidden="true"><i class="casting-icon__profile"></i></span>
            <h2>{{ 'marketplace.hub.talentTitle' | translate }}</h2>
            <p>{{ 'marketplace.hub.talentText' | translate }}</p>
            <div class="casting-path__actions">
              @if (signedIn() && !access.can('submit-talent')) {
                <p class="casting-path__note">{{ 'marketplace.hub.talentViewersOnly' | translate }}</p>
              } @else {
                <a [routerLink]="talentRoute" class="mk-btn mk-btn--ghost">
                  {{ 'marketplace.hub.talentAction' | translate }} <span aria-hidden="true">→</span>
                </a>
              }
            </div>
          </article>
        }

        <article class="casting-path">
          <span class="casting-icon" aria-hidden="true"><i class="casting-icon__film"></i></span>
          <h2>{{ 'marketplace.hub.producerTitle' | translate }}</h2>
          <p>{{ 'marketplace.hub.producerText' | translate }}</p>
          <div class="casting-path__actions">
            @if (access.can('post-casting')) {
              <a routerLink="/producer/casting/new" class="mk-btn">{{ 'marketplace.nav.postCasting' | translate }}</a>
              <a routerLink="/producer/actors" class="mk-btn mk-btn--ghost">{{ 'marketplace.nav.findActors' | translate }}</a>
            } @else if (access.can('moderation')) {
              <a routerLink="/admin/marketplace" class="mk-btn">{{ 'admin.nav.marketplace' | translate }}</a>
            } @else if (signedIn()) {
              <p class="casting-path__note">{{ 'marketplace.hub.producerUpgrade' | translate }}</p>
              @if (isViewer()) {
                <button #upgradeButton type="button" class="mk-btn mk-btn--ghost" aria-haspopup="dialog"
                  (click)="header.openProducerUpgrade(upgradeButton)">{{ 'header.becomeProducer' | translate }}</button>
              }
            } @else {
              <a routerLink="/login" [queryParams]="signInParams" class="mk-btn mk-btn--ghost">{{ 'marketplace.hub.signIn' | translate }}</a>
            }
          </div>
        </article>
      </div>
    </main>

    <app-ad-slot placement="casting" />
<app-footer />
  `,
})
export class ActorsCastingComponent {
  private readonly auth = inject(AuthService);
  readonly access = inject(MarketplaceAccessService);

  readonly talentRoute = marketplaceFeature('submit-talent').route!;
  readonly signInParams = { [RETURN_URL_PARAM]: '/actors-casting' };
  readonly signedIn = this.auth.isLoggedIn;
  readonly isViewer = computed(() => this.access.user()?.role === 'Viewer');
  /** Guests see every path (sign-in comes next); admins only moderate. */
  readonly showActorPaths = computed(() => !this.signedIn() || this.access.can('casting-calls'));
}
