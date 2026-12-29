import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AppLang, LanguageService } from '../../services/language.service';

@Component({
  selector: 'app-language-switcher',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:pointerdown)': 'dismissOutside($event)',
    '(focusout)': 'dismissOutside($event, $event.relatedTarget)',
    '(keydown.escape)': 'escape($event)',
  },
  template: `
    <button #trigger type="button" class="trigger" [attr.aria-expanded]="open()"
      [attr.aria-label]="('producerUi.layout.changeLanguage' | translate) + ' · ' + names[language.currentLang()]"
      (click)="open.set(!open())">
      <span [attr.lang]="language.currentLang()">{{ names[language.currentLang()] }}</span>
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16">
        <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" />
      </svg>
    </button>
    @if (open()) {
      <div class="options">
        @for (code of codes; track code) {
          <button type="button" [attr.lang]="code" [attr.aria-pressed]="language.currentLang() === code"
            (click)="select(code, trigger)">
            {{ names[code] }}
            @if (language.currentLang() === code) { <span aria-hidden="true">✓</span> }
          </button>
        }
      </div>
    }
  `,
  styles: [`
    :host { position: relative; display: inline-flex; flex: none; }
    button { color: #f4f4f5; font: inherit; cursor: pointer; }
    button:focus-visible { outline: 2px solid #c3a250; outline-offset: 2px; }
    .trigger {
      display: inline-flex; align-items: center; gap: 0.35rem; min-height: 36px;
      white-space: nowrap; padding: 0.25rem 0.625rem; border-radius: 20px;
      border: 1px solid #52525b; background: rgb(255 255 255 / 6%);
      font-size: 0.8125rem; font-weight: 600;
    }
    .trigger:hover, .trigger[aria-expanded='true'] { border-color: #c3a250; }
    .trigger[aria-expanded='true'] svg { transform: rotate(180deg); }
    .options {
      position: absolute; z-index: 300; inset-block-start: calc(100% + 6px); inset-inline-end: 0;
      min-width: 146px; background: #18181b; border: 1px solid #3f3f46;
      border-radius: 10px; padding: 0.25rem; box-shadow: 0 8px 24px rgb(0 0 0 / 45%);
    }
    .options button {
      display: flex; justify-content: space-between; align-items: center; gap: 0.5rem;
      width: 100%; padding: 0.5rem; min-height: 44px; border: 0;
      border-radius: 6px; background: transparent; font-size: 0.875rem;
    }
    .options button:hover { background: #27272a; }
    .options button[aria-pressed='true'] { color: #c3a250; }
    @media (max-width: 480px) {
      .trigger { min-height: 44px; padding-inline: 0.4rem; }
      .trigger svg { display: none; }
    }
  `],
})
export class LanguageSwitcherComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  protected readonly language = inject(LanguageService);
  protected readonly open = signal(false);
  protected readonly codes: readonly AppLang[] = ['en', 'rw', 'fr'];
  protected readonly names = { en: 'English', rw: 'Kinyarwanda', fr: 'Français' };

  protected dismissOutside(event: Event, target = event.target): void {
    if (this.open() && !this.host.nativeElement.contains(target as Node | null)) {
      this.open.set(false);
    }
  }

  protected escape(event: Event): void {
    if (this.open()) {
      event.stopPropagation();
      this.close(this.trigger().nativeElement);
    }
  }

  protected select(code: AppLang, trigger: HTMLButtonElement): void {
    this.language.setLanguage(code);
    this.close(trigger);
  }

  private close(trigger: HTMLButtonElement): void {
    this.open.set(false);
    trigger.focus();
  }
}
