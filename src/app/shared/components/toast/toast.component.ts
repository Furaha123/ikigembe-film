import { Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-toast',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    @if (toasts.activeOutlet() === outlet()) {
      <div class="toast-stack" aria-live="polite" aria-relevant="additions">
        @for (toast of toasts.notifications(); track toast.id) {
          <div class="toast" [attr.data-tone]="toast.tone" [class.toast--leaving]="toast.leaving">
            <svg class="toast__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              @if (toast.tone === 'success') { <path d="m8 12 3 3 5-6" /> }
              @else if (toast.tone === 'info') { <path d="M12 11v6m0-10v2" /> }
              @else { <path d="M12 7v6m0 3v1" /> }
            </svg>
            <p class="toast__message">{{ toast.message | translate: toast.params }}</p>
            <button class="toast__close" type="button" [disabled]="toast.leaving" [attr.aria-label]="'marketplace.common.close' | translate" (click)="toasts.dismiss(toast.id)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
            </button>
            <span class="toast__progress" [style.animation-duration.ms]="toast.duration" aria-hidden="true"></span>
          </div>
        }
      </div>
    }
  `,
  styleUrl: './toast.component.scss',
})
export class ToastComponent {
  readonly toasts = inject(ToastService);
  readonly outlet = input<symbol | null>(null);
}
