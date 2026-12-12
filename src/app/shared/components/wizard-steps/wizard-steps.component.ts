import { Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Progress indicator for the marketplace wizards (apply, talent video, access,
 * post casting). Each wizard owns its own step state.
 */
@Component({
  selector: 'app-wizard-steps',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <ol class="wz-steps" [attr.aria-label]="'marketplace.wizard.progress' | translate">
      @for (label of steps(); track label; let i = $index) {
        <li [class.done]="i !== current() && i < completedCount()" [class.current]="i === current()"
            [attr.aria-current]="i === current() ? 'step' : null">
          @if (i !== current() && i < completedCount() && interactive()) {
            <button type="button" class="wz-link" (click)="stepSelected.emit(i)">
              <span class="wz-dot" aria-hidden="true">✓</span>
              <span class="wz-label">{{ label | translate }}</span>
            </button>
          } @else {
          <span class="wz-dot" aria-hidden="true">{{ i !== current() && i < completedCount() ? '✓' : i + 1 }}</span>
          <span class="wz-label">{{ label | translate }}</span>
          }
        </li>
      }
    </ol>
    @if (!compact()) {
      <p class="wz-count">{{ 'marketplace.wizard.stepOf' | translate: { n: current() + 1, total: steps().length } }}</p>
    }
  `,
  styles: [`
    :host { display: block; margin-bottom: 1.25rem; }
    .wz-steps { list-style: none; display: flex; gap: .5rem; margin: 0; padding: 0; overflow: hidden; }
    li { flex: 1 1 0; min-width: 0; display: flex; align-items: center; gap: .45rem; color: #b3b3b3; font-size: .8rem; }
    li::after { content: ''; flex: 1; height: 2px; background: #4a4a4a; border-radius: 2px; }
    li:last-child::after { display: none; }
    li.done::after { background: var(--ik-gold); }
    .wz-dot {
      flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center;
      border: 1px solid #4a4a4a; font-weight: 700; font-size: .8rem; color: #e5e5e5;
    }
    li.current .wz-dot { background: var(--ik-gold); border-color: var(--ik-gold); color: #09090b; }
    li.done .wz-dot { background: var(--ik-gold); border-color: var(--ik-gold); color: #09090b; }
    li.current { color: var(--ik-gold); }
    .wz-label { overflow-wrap: anywhere; }
    .wz-link { display: flex; align-items: center; gap: .45rem; min-height: 44px; padding: 2px;
      border: 0; background: transparent; color: inherit; font: inherit; text-align: start; cursor: pointer; }
    .wz-link:hover { color: var(--ik-gold); }
    .wz-link:focus-visible { outline: 2px solid var(--ik-gold); outline-offset: -2px; }
    :host(.tw-steps) .wz-steps { gap: .375rem; }
    :host(.tw-steps) .wz-dot { width: 24px; height: 24px; font-size: .75rem; }
    :host(.tw-steps) .wz-link { min-height: var(--talent-control-height); }
    @media (max-width: 640px) {
      .wz-link .wz-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    }
    .wz-count { margin: .5rem 0 0; color: #b3b3b3; font-size: .8rem; }
    @media (max-width: 640px) {
      li:not(.current) > .wz-label { display: none; }
      li.current { flex: 2 1 auto; }
      :host(.tw-steps) .wz-link { min-width: 44px; justify-content: center; }
      :host(.tw-steps) li:has(.wz-link) { min-width: 44px; }
    }
  `],
})
export class WizardStepsComponent {
  /** Translation keys, one per step. */
  readonly steps = input.required<readonly string[]>();
  /** Zero-based index of the current step. */
  readonly current = input.required<number>();
  /** Keep just the numbered labels when the surrounding page repeats the step heading. */
  readonly compact = input(false);
  readonly interactive = input(false);
  readonly completedBefore = input(0);
  readonly completedCount = computed(() => Math.max(this.current(), this.completedBefore()));
  readonly stepSelected = output<number>();
}
