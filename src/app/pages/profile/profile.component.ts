import { ToastService } from '../../shared/services/toast.service';
import { Component, DestroyRef, inject, OnInit, PLATFORM_ID, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProducerProfile } from '../../shared/models/movie-api.interface';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService, UserProfile, NotificationPreferences } from '../../core/services/auth.service';
import { PaymentService, PaymentHistoryItem, PaymentReceipt } from '../../core/services/payment.service';
import { purchaseViewLabel } from '../../shared/utils/purchase-view-status';
import { ProducerWalletComponent } from '../../producer/pages/wallet/producer-wallet.component';
import { ProducerWithdrawalsComponent } from '../../producer/pages/withdrawals/producer-withdrawals.component';
import { ProducerStatementsComponent } from '../../producer/pages/statements/producer-statements.component';
import { ProducerTransactionsComponent } from '../../producer/pages/billing/producer-transactions.component';
import { HeaderComponent } from '../../core/components/header/header.component';
import { environment } from '../../../environments/environment';


import { ModalBackdropDirective } from '../../shared/directives/modal-backdrop.directive';
type ProfileImage = 'avatar' | 'cover';
type ImageEdit = { file?: File; preview?: string; remove?: boolean; error?: boolean };

interface EditableProducerProfile extends ProducerProfile {
  display_name: string;
}

@Component({
  selector: 'app-profile',
  imports: [RouterLink, ProducerWalletComponent, ProducerWithdrawalsComponent, ProducerStatementsComponent, ProducerTransactionsComponent, ModalBackdropDirective, CommonModule, ReactiveFormsModule, HeaderComponent, TranslatePipe],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss'
})
export class ProfileComponent implements OnInit {
  private readonly toast = inject(ToastService);
  private readonly authService    = inject(AuthService);
  private readonly paymentService = inject(PaymentService);
  private readonly fb             = inject(FormBuilder);
  private readonly translate      = inject(TranslateService);
  private readonly platformId     = inject(PLATFORM_ID);
  private readonly http           = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly publicBioUrl   = `${environment.apiUrl}/producer/profile/`;

  readonly userRole = this.authService.userRole;
  /** True under /producer/settings and /admin/settings, where the dashboard layout provides navigation. */
  readonly embedded = !!inject(ActivatedRoute).snapshot.data['embedded'];

  readonly route = inject(ActivatedRoute);
  private readonly settingsTab = signal(this.route.snapshot.queryParamMap.get('tab'));
  readonly billingTab = computed(() => this.settingsTab() === 'billing');
  readonly publicProfileTab = computed(() => this.settingsTab() === 'public-profile');

  readonly editableProfile = signal<EditableProducerProfile | null>(null);
  readonly displayName = this.fb.nonNullable.control('');
  readonly imageFields = ['avatar', 'cover'] as const;
  readonly imageEdits = signal<Record<ProfileImage, ImageEdit>>({ avatar: {}, cover: {} });
  readonly publicBio = this.fb.nonNullable.control('');
  readonly publicBioLoadState = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly publicBioSaveState = signal<'idle' | 'saving'>('idle');

  get publicBioLength(): number {
    return Array.from(this.publicBio.value.trim()).length;
  }

  get publicBioValid(): boolean {
    const length = this.publicBioLength;
    return this.publicBio.value === (this.editableProfile()?.bio ?? '') || (length >= 20 && length <= 400);
  }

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
  profileError     = signal<string | null>(null);

  profileEditForm = this.fb.group({
    first_name:   ['', Validators.required],
    last_name:    ['', Validators.required],
    phone_number: [''],
  });

  isSavingNotifs = signal(false);

  isSavingPassword = signal(false);
  passwordErrors = signal<{ current?: string; new?: string; confirm?: string; general?: string }>({});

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

  constructor() {
    this.destroyRef.onDestroy(() => this.clearImageEdits());
  }

  ngOnInit() {
    this.route.queryParamMap.subscribe(params => {
      this.settingsTab.set(params.get('tab'));
      if (this.userRole() === 'Producer' && this.publicProfileTab() && this.publicBioLoadState() === 'idle') {
        this.loadPublicBio();
      }
    });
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

  loadPublicBio(): void {
    this.publicBioLoadState.set('loading');
    this.http.get<EditableProducerProfile>(this.publicBioUrl)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: profile => {
          this.setEditableProfile(profile);
          this.publicBioLoadState.set('ready');
        },
        error: () => this.publicBioLoadState.set('error'),
      });
  }

  profileImage(field: ProfileImage): string | null {
    const edit = this.imageEdits()[field];
    if (edit.remove) return null;
    return edit.preview ?? this.editableProfile()?.[field === 'avatar' ? 'avatar_url' : 'cover_url'] ?? null;
  }

  selectProfileImage(field: ProfileImage, input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024 || !file.size) {
      this.imageEdits.update(edits => ({ ...edits, [field]: { ...edits[field], error: true } }));
      this.publicBioSaveState.set('idle');
      return;
    }

    this.setImageEdit(field, { file, preview: URL.createObjectURL(file) });
  }

  removeProfileImage(field: ProfileImage): void {
    this.setImageEdit(field, { remove: true });
  }

  profileImageFailed(field: ProfileImage, image: HTMLImageElement): void {
    image.hidden = true;
    if (this.imageEdits()[field].preview === image.getAttribute('src')) {
      this.imageEdits.update(edits => ({ ...edits, [field]: { ...edits[field], error: true } }));
    }
  }

  private setImageEdit(field: ProfileImage, edit: ImageEdit): void {
    const previous = this.imageEdits()[field].preview;
    if (previous) URL.revokeObjectURL(previous);
    this.imageEdits.update(edits => ({ ...edits, [field]: edit }));
    this.publicBioSaveState.set('idle');
  }

  private clearImageEdits(): void {
    for (const field of this.imageFields) {
      const preview = this.imageEdits()[field].preview;
      if (preview) URL.revokeObjectURL(preview);
    }
    this.imageEdits.set({ avatar: {}, cover: {} });
  }

  private setEditableProfile(profile: EditableProducerProfile): void {
    this.editableProfile.set(profile);
    this.displayName.reset(profile.display_name ?? '');
    this.publicBio.reset(profile.bio ?? '');
  }

  savePublicBio(): void {
    this.publicBio.markAsTouched();
    const profile = this.editableProfile();
    if (!profile || !this.publicBioValid || this.publicBioSaveState() === 'saving') return;

    const data = new FormData();
    const displayName = this.displayName.value.trim();
    if (displayName !== (profile.display_name ?? '')) data.set('display_name', displayName);
    if (this.publicBio.value !== (profile.bio ?? '')) data.set('bio', this.publicBio.value.trim());
    for (const field of this.imageFields) {
      const edit = this.imageEdits()[field];
      if (edit.error) return;
      if (edit.file) data.set(field, edit.file);
      if (edit.remove) data.set(`remove_${field}`, 'true');
    }

    this.publicBioSaveState.set('saving');
    this.http.patch<EditableProducerProfile>(this.publicBioUrl, data)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: updated => {
          this.setEditableProfile(updated);
          this.clearImageEdits();
          this.publicBioSaveState.set('idle');
          this.toast.success('profile.publicBio.saved');
        },
        error: () => {
          this.publicBioSaveState.set('idle');
          this.toast.error('profile.publicBio.saveFailed');
        },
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
        this.toast.success('profile.account.updated');
        this.isEditingProfile.set(false);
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
    this.authService.updateNotifications(this.notifForm.value as Partial<NotificationPreferences>).subscribe({
      next: () => {
        this.isSavingNotifs.set(false);
        this.toast.success('profile.notifications.saved');
      },
      error: () => {
        this.isSavingNotifs.set(false);
        this.toast.error('profile.notifications.saveFailed');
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
    this.passwordErrors.set({});

    this.authService.changePassword(current_password!, new_password!, confirm_password!).subscribe({
      next: () => {
        this.isSavingPassword.set(false);
        this.toast.success('profile.password.changed');
        this.passwordForm.reset();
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

  // ── Receipt ─────────────────────────────────────────────
  receipt        = signal<PaymentReceipt | null>(null);
  receiptLoading = signal<string | null>(null);

  openReceipt(depositId: string): void {
    this.receiptLoading.set(depositId);
    this.paymentService.getReceipt(depositId).subscribe({
      next: (r) => { this.receiptLoading.set(null); this.receipt.set(r); },
      error: (err: unknown) => {
        this.receiptLoading.set(null);
        this.toast.error('payments.receipt.loadFailed');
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
