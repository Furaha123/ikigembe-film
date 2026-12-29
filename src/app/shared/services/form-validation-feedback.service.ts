import { afterNextRender, DestroyRef, ElementRef, inject, Injectable, Injector } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ToastService } from './toast.service';

export interface InvalidFormField {
  key: string;
  label: string;
}

/**
 * Provide on a form or wizard component to scope focus to its host.
 * Put data-validation-field on focusable controls, or on a wrapper with
 * tabindex="-1". Activate the invalid wizard step before calling report().
 */
@Injectable()
export class FormValidationFeedback {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private pendingFocus?: ReturnType<typeof afterNextRender>;
  private highlight?: Animation;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelFocus());
  }

  report(fields: readonly InvalidFormField[], fallbackSelector?: string): void {
    if (!fields.length) return;
    const labels = fields.map(field => this.translate.instant(field.label)).join(', ');
    this.toast.error('formValidation.summary', { fields: labels });

    this.cancelFocus();
    const keys = new Set(fields.map(field => field.key));
    this.pendingFocus = afterNextRender(() => {
      const controls = this.host.querySelectorAll<HTMLElement>('[data-validation-field]');
      const target = Array.from(controls).find(control =>
        keys.has(control.dataset['validationField'] ?? '') &&
        !control.matches(':disabled, [aria-disabled="true"]') && control.getClientRects().length > 0
      ) ?? (fallbackSelector ? this.host.querySelector<HTMLElement>(fallbackSelector) : null);
      if (!target) return;

      const reduceMotion = target.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'center' });
      target.focus({ preventScroll: true });
      const ring = { outline: '2px solid var(--ik-gold, #c3a250)', outlineOffset: '3px' };
      this.highlight = target.animate?.([ring, ring], { duration: 2200 });
    }, { injector: this.injector });
  }

  cancelFocus(): void {
    this.pendingFocus?.destroy();
    this.pendingFocus = undefined;
    this.highlight?.cancel();
  }
}
