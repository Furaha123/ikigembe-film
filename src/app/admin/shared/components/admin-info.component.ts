import { Component, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-admin-info',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <button #trigger type="button" [class.large-target]="largeTarget()" [attr.popovertarget]="panelId()"
            [attr.aria-expanded]="open()"
            [attr.aria-controls]="panelId()"
            (click)="toggleFallback(panel)"
            [attr.aria-label]="'admin.infoAbout' | translate: { topic: (topicKey() | translate) }">
      <span aria-hidden="true">i</span>
    </button>
    <div #panel class="info-panel" [class.fallback-open]="open()"
         [id]="panelId()" popover="auto" role="note" tabindex="-1"
         (toggle)="syncPopover(panel)"
         (keydown.escape)="closeFallback(panel, trigger)">
      <ng-content />
    </div>
  `,
  styles: `
    :host { display: inline-flex; vertical-align: middle; }

    button {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      padding: 0;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--ik-gold);
      cursor: pointer;
    }

    button:hover { background: rgb(var(--ik-gold-rgb) / .1); }
    button:focus-visible { outline: 2px solid var(--ik-gold); outline-offset: 1px; }

    button span {
      display: grid;
      place-items: center;
      width: 15px;
      height: 15px;
      border: 1px solid currentColor;
      border-radius: 50%;
      font: 600 11px/1 system-ui, sans-serif;
    }

    button.large-target {
      width: 44px;
      height: 44px;
      margin-block: -8px;
    }

    .info-panel {
      box-sizing: border-box;
      width: min(21rem, calc(100vw - 2rem));
      max-height: calc(100dvh - 2rem);
      overflow: auto;
      padding: .75rem;
      border: 1px solid var(--ik-border-strong);
      border-radius: var(--ik-radius);
      background: var(--ik-surface-raised);
      color: var(--ik-text);
      box-shadow: 0 8px 24px rgb(0 0 0 / .45);
      font: 400 .8125rem/1.5 system-ui, sans-serif;
      text-align: start;
    }

    @supports (position-area: block-end) {
      .info-panel {
        inset: auto;
        margin: .25rem;
        position-area: block-end span-inline-end;
        position-try-fallbacks: flip-inline, flip-block, flip-block flip-inline;
      }
    }

    @supports not selector(:popover-open) {
      .info-panel { display: none; }
      .info-panel.fallback-open {
        display: block;
        position: fixed;
        inset: 50% auto auto 50%;
        transform: translate(-50%, -50%);
        z-index: 10;
      }
    }
  `,
})
export class AdminInfoComponent {
  readonly panelId = input.required<string>();
  readonly topicKey = input.required<string>();
  readonly largeTarget = input(false);
  protected readonly open = signal(false);

  protected syncPopover(panel: HTMLElement): void {
    const open = panel.matches(':popover-open');
    this.open.set(open);
    if (open) panel.focus();
  }

  protected toggleFallback(panel: HTMLElement): void {
    if (typeof panel.showPopover === 'function') return;

    this.open.update(open => !open);
    if (this.open()) requestAnimationFrame(() => panel.focus());
  }

  protected closeFallback(panel: HTMLElement, trigger: HTMLButtonElement): void {
    if (typeof panel.showPopover === 'function' || !this.open()) return;

    this.open.set(false);
    trigger.focus();
  }
}
