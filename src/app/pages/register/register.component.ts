import { ToastService } from '../../shared/services/toast.service';
import {
  Component,
  inject,
  signal,
  PLATFORM_ID,
  AfterViewInit,
  OnInit,
  OnDestroy,
  ElementRef,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser, CommonModule } from '@angular/common';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { RETURN_URL_PARAM } from '../../shared/utils/safe-redirect';
import {
  AuthService,
  RegisterErrors,
  resendCooldownLabel,
} from '../../core/services/auth.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { SeoService } from '../../core/services/seo.service';
import { TranslatePipe } from '@ngx-translate/core';
import {
  apiErrorMessage,
  apiErrorReference,
} from '../../shared/utils/api-error';
import { ErrorReferenceComponent } from '../../shared/components/error-reference/error-reference.component';

/** The Google Identity Services global (loaded by a script tag), as far as this page uses it. */
interface GoogleIdentity {
  accounts: {
    id: {
      initialize(cfg: {
        client_id: string;
        callback: (r: { credential: string }) => void;
      }): void;
      renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
    };
  };
}

const GOOGLE_CLIENT_ID =
  '315063576340-7m07t5n12jerr8qjhalushs82h2c5rjl.apps.googleusercontent.com';

@Component({
  selector: 'app-register',
  imports: [
    ReactiveFormsModule,
    CommonModule,
    RouterLink,
    TranslatePipe,
    ErrorReferenceComponent,
  ],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly analytics = inject(AnalyticsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly returnUrl = this.route.snapshot.queryParamMap.get(RETURN_URL_PARAM);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly seo = inject(SeoService);

  private cooldownTimer?: ReturnType<typeof setInterval>;

  googleBtnContainer = viewChild<ElementRef>('googleBtn');

  // ── Viewer form ──────────────────────────────────────────
  form = this.fb.group(
    {
      first_name: ['', [Validators.required, Validators.minLength(2)]],
      last_name: ['', [Validators.required, Validators.minLength(2)]],
      email: ['', [Validators.required, Validators.email]],
      phone_number: ['', [Validators.pattern(/^\+?[0-9\s-]{7,15}$/)]],
      password: ['', [Validators.required, Validators.minLength(8)]],
      password_confirm: ['', Validators.required],
    },
    { validators: RegisterComponent.passwordMatchValidator },
  );

  isLoading = signal(false);
  googleLoading = signal(false);
  serverErrors = signal<RegisterErrors>({});
  /** A failure that isn't a field error (server or network): message (or translation key) and reference. */
  formError = signal<{ text: string | null; ref: string | null } | null>(null);
  showPassword = signal(false);
  showConfirm = signal(false);

  get first_name() {
    return this.form.get('first_name');
  }
  get last_name() {
    return this.form.get('last_name');
  }
  get email() {
    return this.form.get('email');
  }
  get phone_number() {
    return this.form.get('phone_number');
  }
  get password() {
    return this.form.get('password');
  }
  get password_confirm() {
    return this.form.get('password_confirm');
  }

  // ── Post-registration state ───────────────────────────────
  registered = signal(false);
  registeredEmail = signal('');
  isResending = signal(false);
  resendCooldown = signal(0);

  // ── Lifecycle ────────────────────────────────────────────
  ngOnInit(): void {
    this.seo.setTranslated({
      titleKey: 'auth.register.seoTitle',
      noIndex: true,
    });
  }

  ngAfterViewInit() {
    if (isPlatformBrowser(this.platformId)) {
      this.tryInitGoogleButton(0);
    }
  }

  ngOnDestroy(): void {
    clearInterval(this.cooldownTimer);
  }

  // ── Submit ───────────────────────────────────────────────
  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.serverErrors.set({});
    this.formError.set(null);

    const val = this.form.value as {
      first_name: string;
      last_name: string;
      email: string;
      phone_number: string;
      password: string;
      password_confirm: string;
    };
    const payload = {
      ...val,
      phone_number: val.phone_number || undefined,
      analytics_visitor: this.analytics.context('/register')?.visitor,
    };

    this.authService.register(payload).subscribe({
      next: () => {
        this.isLoading.set(false);
        this.registeredEmail.set(val.email);
        this.registered.set(true);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.showError(err);
      },
    });
  }

  // ── Resend verification ──────────────────────────────────
  resendEmail(): void {
    const email = this.registeredEmail();
    if (!email || this.isResending() || this.resendCooldown() > 0) return;

    this.isResending.set(true);

    this.authService.requestVerificationEmail(email).subscribe((result) => {
      this.isResending.set(false);
      if (result.sent) this.toast.success('auth.register.resendSuccess');
      else if (result.message === 'auth.common.resendTooMany')
        this.toast.warning(result.message);
      else this.toast.error('auth.common.resendFailed');
      if (result.cooldownSeconds > 0)
        this.startCooldown(result.cooldownSeconds);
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

  // ── Google ───────────────────────────────────────────────
  private tryInitGoogleButton(attempt: number) {
    const container = this.googleBtnContainer()?.nativeElement;
    const gsi = (globalThis as { google?: GoogleIdentity }).google;

    if (!gsi || !container) {
      if (attempt < 10)
        setTimeout(() => this.tryInitGoogleButton(attempt + 1), 300);
      return;
    }

    gsi.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: (response) => this.handleGoogleCredential(response.credential),
    });

    gsi.accounts.id.renderButton(container, {
      theme: 'outline',
      size: 'large',
      width: container.offsetWidth || 340,
      text: 'signup_with',
      shape: 'rectangular',
    });
  }

  private handleGoogleCredential(idToken: string) {
    this.googleLoading.set(true);
    this.serverErrors.set({});

    this.authService
      .loginWithGoogle(idToken, this.analytics.context('/register')?.visitor)
      .subscribe({
        next: () => {
          this.googleLoading.set(false);
          this.router.navigateByUrl(
            this.authService.postLoginUrl(this.returnUrl),
            { replaceUrl: true },
          );
        },
        error: (err) => {
          this.googleLoading.set(false);
          this.showError(err);
        },
      });
  }

  private showError(err: { status?: number; error?: unknown }): void {
    if (err.status === 400 && err.error && typeof err.error === 'object') {
      this.serverErrors.set(err.error as RegisterErrors);
      return;
    }
    this.formError.set({
      text: apiErrorMessage(err),
      ref: apiErrorReference(err),
    });
  }

  static passwordMatchValidator(
    control: AbstractControl,
  ): ValidationErrors | null {
    const password = control.get('password')?.value;
    const confirm = control.get('password_confirm')?.value;
    return password && confirm && password !== confirm
      ? { passwordMismatch: true }
      : null;
  }
}
