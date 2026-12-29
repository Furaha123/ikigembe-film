import {
  Component,
  inject,
  signal,
  PLATFORM_ID,
  AfterViewInit,
  OnInit,
  ElementRef,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser, CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { RETURN_URL_PARAM } from '../../shared/utils/safe-redirect';
import { AuthService } from '../../core/services/auth.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { SeoService } from '../../core/services/seo.service';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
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

interface LoginErrors {
  email?: string[];
  password?: string[];
  non_field_errors?: string[];
  detail?: string;
}

@Component({
  selector: 'app-login',
  imports: [
    ReactiveFormsModule,
    CommonModule,
    RouterLink,
    TranslatePipe,
    ErrorReferenceComponent,
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent implements AfterViewInit, OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly analytics = inject(AnalyticsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  /** Page the visitor was sent here from (validated by AuthService.postLoginUrl). */
  readonly returnUrl = this.route.snapshot.queryParamMap.get(RETURN_URL_PARAM);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly seo = inject(SeoService);
  private readonly translate = inject(TranslateService);

  googleBtnContainer = viewChild<ElementRef>('googleBtn');

  form = this.fb.group({
    identifier: ['', Validators.required],
    password: ['', Validators.required],
  });

  isLoading = signal(false);
  googleLoading = signal(false);
  serverErrors = signal<LoginErrors>({});
  /** Support reference of the last failed request (X-Request-ID). */
  errorRef = signal<string | null>(null);
  showPassword = signal(false);

  get identifier() {
    return this.form.get('identifier');
  }
  get password() {
    return this.form.get('password');
  }

  ngOnInit() {
    this.seo.setTranslated({ titleKey: 'auth.login.seoTitle', noIndex: true });
  }

  ngAfterViewInit() {
    if (isPlatformBrowser(this.platformId)) {
      this.tryInitGoogleButton(0);
    }
  }

  private tryInitGoogleButton(attempt: number) {
    const container = this.googleBtnContainer()?.nativeElement;
    const gsi = (globalThis as { google?: GoogleIdentity }).google;

    if (!gsi || !container) {
      if (attempt < 10) {
        setTimeout(() => this.tryInitGoogleButton(attempt + 1), 300);
      }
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
      text: 'signin_with',
      shape: 'rectangular',
    });
  }

  private navigateByRole() {
    this.router.navigateByUrl(this.authService.postLoginUrl(this.returnUrl), {
      replaceUrl: true,
    });
  }

  private handleGoogleCredential(idToken: string) {
    this.googleLoading.set(true);
    this.serverErrors.set({});

    this.authService
      .loginWithGoogle(idToken, this.analytics.context('/login')?.visitor)
      .subscribe({
        next: () => {
          this.googleLoading.set(false);
          this.navigateByRole();
        },
        error: (err) => {
          this.googleLoading.set(false);
          this.errorRef.set(apiErrorReference(err));
          this.serverErrors.set(
            err.status === 400 && err.error
              ? err.error
              : {
                  detail:
                    apiErrorMessage(err) ??
                    this.translate.instant('auth.login.failed'),
                },
          );
        },
      });
  }

  onSubmit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.serverErrors.set({});
    this.errorRef.set(null);

    const { identifier, password } = this.form.value as {
      identifier: string;
      password: string;
    };

    this.authService.login(identifier, password).subscribe({
      next: () => {
        this.isLoading.set(false);
        this.navigateByRole();
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorRef.set(apiErrorReference(err));
        this.serverErrors.set(
          err.status === 400 && err.error
            ? err.error
            : err.status === 429
              ? // Account lockout or too many attempts from this network: the API says how long to wait.
                {
                  detail:
                    (typeof err.error?.detail === 'string' &&
                      err.error.detail) ||
                    this.translate.instant('auth.login.tooManyAttempts'),
                }
              : {
                  detail:
                    apiErrorMessage(err) ??
                    this.translate.instant('auth.login.failed'),
                },
        );
      },
    });
  }
}
