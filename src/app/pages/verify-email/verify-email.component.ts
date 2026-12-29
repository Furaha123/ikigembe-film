import { ToastService } from '../../shared/services/toast.service';
import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService, resendCooldownLabel } from '../../core/services/auth.service';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-verify-email',
  imports: [RouterLink, FormsModule, TranslatePipe],
  templateUrl: './verify-email.component.html',
  styleUrl: './verify-email.component.scss'
})
export class VerifyEmailComponent implements OnInit, OnDestroy {
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly authService = inject(AuthService);

  private cooldownTimer?: ReturnType<typeof setInterval>;

  status       = signal<'loading' | 'success' | 'error' | 'invalid'>('loading');
  errorMessage = signal('');

  resendEmail    = signal('');
  isResending    = signal(false);
  resendCooldown = signal(0);

  ngOnInit() {
    const token = this.route.snapshot.queryParamMap.get('token');
    if (!token) {
      this.status.set('invalid');
      return;
    }

    this.authService.verifyEmail(token).subscribe({
      next: () => this.status.set('success'),
      error: (err) => {
        this.status.set('error');
        const detail =
          err?.error?.detail ??
          err?.error?.token?.[0] ??
          err?.error?.non_field_errors?.[0];
        this.errorMessage.set(detail ?? 'auth.verifyEmail.errorFallback');
      }
    });
  }

  /** Continue into the app as the user the verification just signed in. */
  continueToApp(): void {
    this.router.navigateByUrl(this.authService.homeUrl(), { replaceUrl: true });
  }

  ngOnDestroy(): void {
    clearInterval(this.cooldownTimer);
  }

  requestNewLink(): void {
    const email = this.resendEmail().trim();
    if (!email || this.isResending() || this.resendCooldown() > 0) return;

    this.isResending.set(true);

    this.authService.requestVerificationEmail(email).subscribe(result => {
      this.isResending.set(false);
      if (result.sent) this.toast.success('auth.verifyEmail.resendSuccess');
      else if (result.message === 'auth.common.resendTooMany') this.toast.warning(result.message);
      else this.toast.error('auth.verifyEmail.resendFailed');
      if (result.cooldownSeconds > 0) this.startCooldown(result.cooldownSeconds);
    });
  }

  readonly cooldownLabel = resendCooldownLabel;

  private startCooldown(seconds: number): void {
    clearInterval(this.cooldownTimer);
    this.resendCooldown.set(seconds);
    this.cooldownTimer = setInterval(() => {
      const next = this.resendCooldown() - 1;
      this.resendCooldown.set(next);
      if (next <= 0) {
        clearInterval(this.cooldownTimer);
      }
    }, 1000);
  }
}
