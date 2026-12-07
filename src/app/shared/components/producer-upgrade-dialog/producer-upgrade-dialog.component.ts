import { Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-producer-upgrade-dialog',
  imports: [TranslatePipe],
  template: `
    <dialog #dialog [attr.aria-label]="'profile.upgrade.title' | translate"
      [attr.aria-busy]="upgrading()" (cancel)="onCancel($event)" (close)="restoreFocus()">
      <h2>{{ 'profile.upgrade.title' | translate }}</h2>
      <p>{{ 'profile.upgrade.note' | translate }}</p>
      @if (error(); as message) {
        <p class="error" role="alert">{{ message }}</p>
      }
      <div class="actions">
        <button type="button" class="ik-button" autofocus [disabled]="upgrading()" (click)="dialog.close()">
          {{ 'profile.common.cancel' | translate }}
        </button>
        <button type="button" class="ik-button confirm" [disabled]="upgrading()" (click)="confirm()">
          {{ (upgrading() ? 'profile.upgrade.upgrading' : 'profile.upgrade.confirm') | translate }}
        </button>
      </div>
    </dialog>
  `,
  styles: `
    dialog {
      position: fixed;
      inset: 0;
      margin: auto;
      box-sizing: border-box;
      width: min(30rem, calc(100% - 2rem));
      max-height: calc(100% - 2rem);
      overflow: auto;
      padding: clamp(1.25rem, 4vw, 2rem);
      border: 1px solid var(--ik-border-strong);
      border-radius: var(--ik-radius-card);
      background: var(--ik-surface);
      color: var(--ik-text);
      box-shadow: 0 20px 60px rgb(0 0 0 / 45%);
    }
    dialog::backdrop { background: rgb(0 0 0 / 70%); }
    h2 { margin: 0 0 .75rem; font-size: 1.35rem; }
    p { margin: 0; color: var(--ik-text-muted); line-height: 1.6; }
    .error { margin-top: .75rem; color: var(--ik-danger); }
    .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .75rem; margin-top: 1.25rem; }
    .confirm { background: var(--ik-gold); border-color: var(--ik-gold); color: var(--ik-on-gold); }
    button:disabled { opacity: .65; cursor: wait; }
  `,
})
export class ProducerUpgradeDialogComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private trigger?: HTMLElement;

  readonly upgrading = signal(false);
  readonly error = signal<string | null>(null);

  open(trigger: HTMLElement): void {
    const dialog = this.dialog().nativeElement;
    if (dialog.open || !this.isViewer()) return;
    this.trigger = trigger;
    this.error.set(null);
    dialog.showModal();
  }

  onCancel(event: Event): void {
    if (this.upgrading()) event.preventDefault();
  }

  restoreFocus(): void {
    this.trigger?.focus();
    this.trigger = undefined;
  }

  confirm(): void {
    if (this.upgrading() || !this.isViewer() || !this.dialog().nativeElement.open) return;
    this.upgrading.set(true);
    this.error.set(null);
    this.auth.upgradeToProducer().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.upgrading.set(false);
        this.dialog().nativeElement.close();
        void this.router.navigate(['/producer/onboarding']);
      },
      error: err => {
        this.upgrading.set(false);
        this.error.set(err?.error?.error ?? err?.error?.detail ?? this.translate.instant('profile.upgrade.failed'));
      },
    });
  }

  private isViewer(): boolean {
    return this.auth.isLoggedIn() && this.auth.userRole() === 'Viewer';
  }
}
