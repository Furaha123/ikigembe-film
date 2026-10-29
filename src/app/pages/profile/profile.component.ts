import { Component, inject, OnInit, PLATFORM_ID, signal, computed } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService, UserProfile, NotificationPreferences } from '../../core/services/auth.service';
import { PaymentService, PaymentHistoryItem, PaymentReceipt } from '../../core/services/payment.service';
import { apiErrorMessage } from '../../shared/utils/api-error';
import { purchaseViewLabel } from '../../shared/utils/purchase-view-status';
import { ProducerWalletComponent } from '../../producer/pages/wallet/producer-wallet.component';
import { ProducerWithdrawalsComponent } from '../../producer/pages/withdrawals/producer-withdrawals.component';
import { ProducerStatementsComponent } from '../../producer/pages/statements/producer-statements.component';
import { ProducerTransactionsComponent } from '../../producer/pages/billing/producer-transactions.component';
import { HeaderComponent } from '../../core/components/header/header.component';


import { ModalBackdropDirective } from '../../shared/directives/modal-backdrop.directive';
@Component({
  selector: 'app-profile',
  imports: [RouterLink, ProducerWalletComponent, ProducerWithdrawalsComponent, ProducerStatementsComponent, ProducerTransactionsComponent, ModalBackdropDirective, CommonModule, ReactiveFormsModule, HeaderComponent, TranslatePipe],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss'
})
export class ProfileComponent implements OnInit {
  private readonly authService    = inject(AuthService);
  private readonly paymentService = inject(PaymentService);
  private readonly fb             = inject(FormBuilder);
  private readonly router         = inject(Router);
  private readonly translate      = inject(TranslateService);
  private readonly platformId     = inject(PLATFORM_ID);

  readonly userRole = this.authService.userRole;
  /** True under /producer/settings and /admin/settings, where the dashboard layout provides navigation. */
  readonly embedded = !!inject(ActivatedRoute).snapshot.data['embedded'];

  readonly route = inject(ActivatedRoute);
  readonly billingTab = signal(this.route.snapshot.queryParamMap.get('tab') === 'billing');

  profile = signal<UserProfile | null>(null);
  notifications = signal<NotificationPreferences | null>(null);
  isLoadingProfile = signal(true);
  isLoadingNotifs  = signal(true);

  payments        = signal<PaymentHistoryItem[]>([]);
  // Classify by API purpose, never by a display label or payment status.
  // actor_search preserves business expenses from before producer plans.
  readonly visiblePayments = computed(() => this.userRole() === 'Producer'
    ? this.payments().filter(payment =>
        payment.purpose === 'producer_plan' ||
        payment.purpose === 'casting_announcement' ||
        payment.purpose === 'actor_search')
    : this.payments());
  isLoadingPayments = signal(true);

  isEditingProfile = signal(false);
  isSavingProfile  = signal(false);
  profileSuccess   = signal(false);
  profileError     = signal<string | null>(null);

  profileEditForm = this.fb.group({
    first_name:   ['', Validators.required],
    last_name:    ['', Validators.required],
    phone_number: [''],
  });

  isSavingNotifs = signal(false);
  notifSuccess = signal(false);
  notifError = signal<string | null>(null);

  isSavingPassword = signal(false);
  passwordSuccess = signal(false);
  passwordErrors = signal<{ current?: string; new?: string; confirm?: string; general?: string }>({});

  isUpgrading       = signal(false);
  upgradeError      = signal<string | null>(null);
  showUpgradeConfirm = signal(false);

  passwordForm = this.fb.group({
    current_password: ['', Validators.required],
    new_password:     ['', [Validators.required, Validators.minLength(8)]],
    confirm_password: ['', Validators.required],
  });

  notifForm = this.fb.group({
    notify_new_trailers: [false],
    notify_new_movies:   [false],
    notify_promotions:   [false],
  });

  ngOnInit() {
    this.route.queryParamMap.subscribe(params => this.billingTab.set(params.get('tab') === 'billing'));
    this.authService.getMe().subscribe({
      next: (data) => { this.profile.set(data); this.isLoadingProfile.set(false); },
      error: () => this.isLoadingProfile.set(false),
    });

    this.paymentService.getHistory().subscribe({
      next: (res) => { this.payments.set(res.results); this.isLoadingPayments.set(false); },
      error: ()    => this.isLoadingPayments.set(false),
    });

    this.authService.getNotifications().subscribe({
      next: (data) => {
        this.notifications.set(data);
        this.notifForm.patchValue(data);
        this.isLoadingNotifs.set(false);
      },
      error: () => this.isLoadingNotifs.set(false),
    });
  }

  openProfileEdit(): void {
    const p = this.profile();
    if (!p) return;
    this.profileEditForm.patchValue({
      first_name:   p.first_name,
      last_name:    p.last_name,
      phone_number: p.phone_number ?? '',
    });
    this.profileError.set(null);
    this.profileSuccess.set(false);
    this.isEditingProfile.set(true);
  }

  cancelProfileEdit(): void { this.isEditingProfile.set(false); }

  saveProfile(): void {
    if (this.profileEditForm.invalid || this.isSavingProfile()) return;
    this.isSavingProfile.set(true);
    this.profileError.set(null);
    const val = this.profileEditForm.getRawValue();
    this.authService.updateProfile({
      first_name:   val.first_name!,
      last_name:    val.last_name!,
      phone_number: val.phone_number ?? '',
    }).subscribe({
      next: (updated) => {
        this.profile.set(updated);
        this.isSavingProfile.set(false);
        this.profileSuccess.set(true);
        this.isEditingProfile.set(false);
        setTimeout(() => this.profileSuccess.set(false), 3000);
      },
      error: (err) => {
        this.isSavingProfile.set(false);
        const msg = err?.error?.detail ?? err?.error?.first_name?.[0] ?? err?.error?.last_name?.[0] ?? this.translate.instant('profile.account.updateFailed');
        this.profileError.set(msg);
      },
    });
  }

  saveNotifications() {
    this.isSavingNotifs.set(true);
    this.notifSuccess.set(false);
    this.notifError.set(null);
    this.authService.updateNotifications(this.notifForm.value as Partial<NotificationPreferences>).subscribe({
      next: () => {
        this.isSavingNotifs.set(false);
        this.notifSuccess.set(true);
        setTimeout(() => this.notifSuccess.set(false), 3000);
      },
      error: () => {
        this.isSavingNotifs.set(false);
        this.notifError.set('profile.notifications.saveFailed');
      },
    });
  }

  savePassword() {
    if (this.passwordForm.invalid) { this.passwordForm.markAllAsTouched(); return; }

    const { current_password, new_password, confirm_password } = this.passwordForm.value;
    if (new_password !== confirm_password) {
      this.passwordErrors.set({ confirm: this.translate.instant('profile.password.mismatch') });
      return;
    }

    this.isSavingPassword.set(true);
    this.passwordSuccess.set(false);
    this.passwordErrors.set({});

    this.authService.changePassword(current_password!, new_password!, confirm_password!).subscribe({
      next: () => {
        this.isSavingPassword.set(false);
        this.passwordSuccess.set(true);
        this.passwordForm.reset();
        setTimeout(() => this.passwordSuccess.set(false), 4000);
      },
      error: (err) => {
        this.isSavingPassword.set(false);
        const body = err?.error ?? {};
        const errors: { current?: string; new?: string; general?: string } = {};
        if (body.current_password) errors.current = Array.isArray(body.current_password) ? body.current_password[0] : body.current_password;
        if (body.new_password)     errors.new     = Array.isArray(body.new_password) ? body.new_password[0] : body.new_password;
        if (!Object.keys(errors).length) errors.general = body.detail ?? body.error ?? this.translate.instant('profile.password.genericError');
        this.passwordErrors.set(errors);
      },
    });
  }

  upgradeToProducer(): void {
    if (this.isUpgrading()) return;
    this.isUpgrading.set(true);
    this.upgradeError.set(null);
    this.authService.upgradeToProducer().subscribe({
      next: () => {
        this.isUpgrading.set(false);
        this.router.navigate(['/producer/onboarding']);
      },
      error: (err) => {
        this.isUpgrading.set(false);
        const msg = err?.error?.error ?? err?.error?.detail ?? this.translate.instant('profile.upgrade.failed');
        this.upgradeError.set(msg);
      },
    });
  }

  // ── Receipt ─────────────────────────────────────────────
  receipt        = signal<PaymentReceipt | null>(null);
  receiptLoading = signal<string | null>(null);
  receiptError   = signal<string | null>(null);

  openReceipt(depositId: string): void {
    this.receiptLoading.set(depositId);
    this.receiptError.set(null);
    this.paymentService.getReceipt(depositId).subscribe({
      next: (r) => { this.receiptLoading.set(null); this.receipt.set(r); },
      error: (err: unknown) => {
        this.receiptLoading.set(null);
        this.receiptError.set(apiErrorMessage(err) ?? this.translate.instant('payments.receipt.loadFailed'));
      },
    });
  }

  printReceipt(): void {
    if (isPlatformBrowser(this.platformId)) window.print();
  }

  /** What is left of a film purchase (Available / Watching — until … / Used / Expired / Refunded). */
  readonly viewLabel = purchaseViewLabel;

  paymentStatusClass(status: string): string {
    const s = status.toLowerCase();
    if (s === 'completed') return 'status-ok';
    if (s === 'failed')    return 'status-fail';
    if (s === 'refunded')  return 'status-refunded';
    return 'status-pending';
  }

  getInitials(p: UserProfile): string {
    const name = `${p.first_name} ${p.last_name}`.trim();
    if (!name) return p.email.slice(0, 2).toUpperCase();
    const parts = name.split(' ').filter(Boolean);
    return parts.length >= 2
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : parts[0].slice(0, 2).toUpperCase();
  }
}
