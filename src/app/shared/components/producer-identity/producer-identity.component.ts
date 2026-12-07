import { Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-producer-identity',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <div class="producer-identity" [class.producer-identity--compact]="compact()">
      <span class="producer-identity__avatar" aria-hidden="true">{{ initials() }}</span>
      <div class="producer-identity__copy">
        <span class="producer-identity__label">{{ 'marketplace.casting.producer' | translate }}</span>
        <strong>{{ studio() || name() || '—' }}</strong>
        @if (studio() && name() && studio() !== name()) { <span>{{ name() }}</span> }
      </div>
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .producer-identity { display: flex; align-items: center; gap: .75rem; padding: .85rem; background: #111113; border: 1px solid #27272a; border-radius: 12px; }
    .producer-identity__avatar { display: grid; place-items: center; width: 40px; height: 40px; flex: none; background: rgb(195 162 80 / 12%); color: #c3a250; border: 1px solid rgb(195 162 80 / 20%); border-radius: 10px; font-size: .875rem; font-weight: 500; }
    .producer-identity__copy { min-width: 0; display: grid; gap: .15rem; font-size: .875rem; line-height: 1.5; }
    strong { font-weight: 500; color: #f4f4f5; overflow-wrap: anywhere; }
    span { color: #a1a1aa; overflow-wrap: anywhere; }
    .producer-identity__label { color: #c3a250; font-size: .75rem; }
    .producer-identity--compact { padding: 0; border: 0; background: transparent; }
    .producer-identity--compact .producer-identity__avatar { width: 32px; height: 32px; border-radius: 8px; }
    .producer-identity--compact .producer-identity__label { display: none; }
    .producer-identity--compact .producer-identity__copy > * {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class ProducerIdentityComponent {
  readonly name = input<string | null>('');
  readonly studio = input<string | null>('');
  readonly compact = input(false);
  readonly initials = computed(() => (this.studio() || this.name() || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase() || '?');
}
