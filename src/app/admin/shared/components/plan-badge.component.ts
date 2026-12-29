import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { MarketplacePlan } from '../../../shared/models/marketplace.interface';

/** Shared admin plan identity: the tier and its access stay visible without hovering. */
@Component({
  selector: 'app-admin-plan-badge',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span [class]="'plan-tag plan-' + plan()" [title]="'admin.members.planDetails.' + plan() | translate">
      <strong>{{ 'admin.members.planLabel.' + plan() | translate }}</strong>
      @if (showAccess()) {
        <span class="plan-access">{{ 'admin.members.planAccess.' + plan() | translate }}</span>
      }
    </span>
  `,
  styles: `
    :host { display: inline-block; min-width: 0; max-width: 100%; }
    .plan-tag { display: inline-flex; flex-direction: column; gap: .2rem; max-width: 250px;
      box-sizing: border-box; padding: .4rem .625rem; border: 1px solid var(--plan-border);
      border-radius: .5rem; background: var(--plan-background); line-height: 1.4; white-space: normal;
      overflow-wrap: anywhere; text-align: left; }
    strong { color: var(--plan-accent); font-size: .75rem; font-weight: 600; }
    .plan-access { color: #a1a1aa; font-size: .6875rem; font-weight: 400; }
    .plan-actor { --plan-accent: #93c5fd; --plan-border: rgb(147 197 253 / .25); --plan-background: rgb(147 197 253 / .06); }
    .plan-producer_full { --plan-accent: #c3a250; --plan-border: rgb(195 162 80 / .3); --plan-background: rgb(195 162 80 / .08); }
    .plan-producer_view { --plan-accent: #5eead4; --plan-border: rgb(94 234 212 / .25); --plan-background: rgb(94 234 212 / .06); }
  `,
})
export class AdminPlanBadgeComponent {
  readonly plan = input.required<MarketplacePlan>();
  readonly showAccess = input(true);
}
