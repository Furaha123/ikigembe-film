import { Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-toast',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <div class="toast-stack fixed bottom-6 right-6 z-50" aria-live="polite" aria-atomic="false" aria-relevant="additions">
      @for (toast of toasts.notifications(); track toast.id) {
        <div class="toast bg-[#18181b] border border-[#27272a] shadow-2xl rounded-xl p-4 flex items-center gap-3 min-w-[280px]"
             [class.toast--leaving]="toast.leaving" [class.toast--error]="toast.tone === 'error'" [class.toast--info]="toast.tone === 'info'">
          <svg class="toast__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            @if (toast.tone === 'success') { <path d="m8 12 3 3 5-6" /> }
            @else { <path d="M12 7v6m0 3v1" /> }
          </svg>
          <p class="toast__message text-sm text-zinc-100 font-medium">{{ toast.message | translate }}</p>
          <button class="toast__close" type="button" [attr.aria-label]="'marketplace.common.close' | translate" (click)="toasts.dismiss(toast.id)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
          <span class="toast__progress" [style.animation-duration.ms]="toasts.duration" aria-hidden="true"></span>
        </div>
      }
    </div>
  `,
  styleUrl: './toast.component.scss',
})
export class ToastComponent {
  readonly toasts = inject(ToastService);
}
