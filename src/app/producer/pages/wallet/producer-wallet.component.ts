import { AfterViewInit, Component, ElementRef, ViewChild, inject, OnInit, signal, computed, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import {
  ProducerService, ProducerWallet, ProducerPayouts, PayoutAccount, PayoutMethod,
} from '../../services/producer.service';
import { apiErrorMessage, firstFieldError } from '../../../shared/utils/api-error';
import { LanguageService } from '../../../core/services/language.service';

/** Countries offered first; any ISO code the API accepts can be saved. */
const COUNTRIES = [
  'RW', 'UG', 'KE', 'TZ', 'BI', 'CD', 'ET', 'ZM', 'MW', 'ZA', 'NG', 'GH', 'SN', 'CI', 'CM',
  'EG', 'MA', 'AE', 'US', 'CA', 'GB', 'IE', 'FR', 'BE', 'NL', 'DE', 'CH', 'SE', 'NO', 'DK',
  'IT', 'ES', 'PT', 'PL', 'AU', 'NZ', 'IN', 'CN', 'JP',
];

/** Available earnings can be withdrawn to the saved Mobile Money account. */
@Component({
  selector: 'app-producer-wallet',
  imports: [TranslatePipe, CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './producer-wallet.component.html',
  styleUrl: './producer-wallet.component.scss'
})
export class ProducerWalletComponent implements OnInit, AfterViewInit {
  @Input() mode: 'full' | 'dashboard' | 'billing' = 'full';
  @ViewChild('withdrawalDialog') private withdrawalDialog?: ElementRef<HTMLDialogElement>;
  private readonly route = inject(ActivatedRoute);
  private openFromDashboard = false;
  private readonly producerService = inject(ProducerService);
  private readonly language = inject(LanguageService);
  private readonly fb = inject(FormBuilder);

  wallet = signal<ProducerWallet | null>(null);
  payouts = signal<ProducerPayouts | null>(null);
  isLoading = signal(true);
  loadError = signal('');
  isSaving = signal(false);
  editing = signal(false);
  successMsg = signal('');
  apiError = signal('');
  withdrawing = signal(false);
  withdrawalMessage = signal('');
  withdrawalError = signal('');
  amount = this.fb.nonNullable.control(1, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]);
  private withdrawalRequest: { amount: number; id: string } | null = null;
  canWithdraw = computed(() => !!this.wallet() && this.wallet()!.wallet_balance > 0 &&
    this.account()?.method === 'mobile_money' && this.account()?.country === 'RW' && !this.editing());

  method = signal<PayoutMethod>('mobile_money');
  isBank = computed(() => this.method() === 'bank');
  account = computed(() => this.payouts()?.account ?? null);
  countries = this.countryOptions();

  form = this.fb.nonNullable.group({
    account_holder_name: ['', Validators.required],
    country: ['RW', Validators.required],
    mobile_number: ['+250'],
    mobile_network: [''],
    bank_name: [''],
    account_number: [''],
    swift_code: [''],
  });
  country = signal('RW');
  needsSwift = computed(() => this.isBank() && this.country() !== 'RW');

  ngOnInit() {
    this.openFromDashboard = this.route.snapshot.queryParamMap.get('withdraw') === '1';
    this.form.controls.country.valueChanges.subscribe(c => this.country.set(c));
    this.load();
  }

  ngAfterViewInit() { this.maybeOpenWithdrawal(); }

  private maybeOpenWithdrawal() {
    if (this.openFromDashboard && this.canWithdraw() && this.withdrawalDialog) {
      this.openFromDashboard = false;
      this.openWithdrawal();
    }
  }

  openWithdrawal() {
    if (!this.canWithdraw()) return;
    this.withdrawalError.set('');
    this.withdrawalMessage.set('');
    if (!this.withdrawalRequest) this.amount.setValue(this.wallet()!.wallet_balance);
    this.withdrawalDialog?.nativeElement.showModal();
  }

  closeWithdrawal(event?: Event) {
    if (this.withdrawing()) { event?.preventDefault(); return; }
    this.withdrawalDialog?.nativeElement.close();
  }

  load() {
    this.loadError.set('');
    this.producerService.getWallet().subscribe({
      next: (data) => { this.wallet.set(data); this.maybeOpenWithdrawal(); },
      error: () => { this.wallet.set(null); this.loadError.set('wallet.payouts.loadFailed'); },
    });
    this.producerService.getPayouts().subscribe({
      next: (data) => {
        this.payouts.set(data);
        this.isLoading.set(false);
        if (data.account) this.fill(data.account); else this.editing.set(true);
        this.maybeOpenWithdrawal();
      },
      error: (err: unknown) => {
        this.isLoading.set(false);
        this.loadError.set(apiErrorMessage(err) ?? 'wallet.payouts.loadFailed');
      },
    });
  }

  withdraw() {
    if (this.withdrawing()) return;
    const amount = Number(this.amount.value);
    this.withdrawalMessage.set('');
    this.withdrawalError.set('');
    if (!this.canWithdraw() || this.amount.invalid || !Number.isSafeInteger(amount) ||
        amount > this.wallet()!.wallet_balance) {
      this.withdrawalError.set('wallet.withdraw.invalid');
      return;
    }
    if (!this.withdrawalRequest || this.withdrawalRequest.amount !== amount) {
      this.withdrawalRequest = { amount, id: crypto.randomUUID() };
    }
    this.withdrawing.set(true);
    this.producerService.withdraw(amount, this.withdrawalRequest.id).subscribe({
      next: result => {
        this.withdrawing.set(false);
        this.withdrawalRequest = null;
        this.closeWithdrawal();
        this.withdrawalMessage.set(result.status === 'Failed' ? 'wallet.withdraw.failed' :
          result.status === 'Completed' ? 'wallet.withdraw.completed' : 'wallet.withdraw.processing');
        this.wallet.set(null);
        this.load();
      },
      error: (err: unknown) => {
        this.withdrawing.set(false);
        // Retain the request identifier: retrying an uncertain response must not resend funds.
        this.withdrawalError.set(apiErrorMessage(err) ?? 'wallet.withdraw.error');
      },
    });
  }

  setMethod(method: PayoutMethod) {
    this.method.set(method);
  }

  edit() {
    this.successMsg.set('');
    this.editing.set(true);
  }

  cancelEdit() {
    const account = this.account();
    if (!account) return;
    this.fill(account);
    this.apiError.set('');
    this.editing.set(false);
  }

  save() {
    if (this.isSaving()) return;
    const v = this.form.getRawValue();
    const missing = this.isBank()
      ? !v.bank_name.trim() || !v.account_number.trim() || (this.needsSwift() && !v.swift_code.trim())
      : !v.mobile_number.trim() || !v.mobile_network.trim();
    if (this.form.invalid || missing) {
      this.form.markAllAsTouched();
      this.apiError.set('wallet.payouts.form.incomplete');
      return;
    }
    this.isSaving.set(true);
    this.successMsg.set('');
    this.apiError.set('');
    const payload: PayoutAccount = { ...v, method: this.method() };
    this.producerService.savePayoutAccount(payload).subscribe({
      next: (account) => {
        this.isSaving.set(false);
        this.payouts.update(p => p ? { ...p, account } : p);
        this.fill(account);
        this.editing.set(false);
        this.successMsg.set('wallet.payouts.form.saved');
      },
      error: (err: unknown) => {
        this.isSaving.set(false);
        this.apiError.set(firstFieldError(err) ?? apiErrorMessage(err) ?? 'wallet.payouts.form.failed');
      },
    });
  }

  /** "MTN · +250788…456" / "Bank of Kigali · …6789" — enough to recognise it, not to copy it. */
  accountSummary(a: PayoutAccount): string {
    if (a.method === 'mobile_money') return `${a.mobile_network} · ${this.mask(a.mobile_number)}`;
    return `${a.bank_name} · ${this.mask(a.account_number)}`;
  }

  countryName(code: string): string {
    return this.countries.find(c => c.code === code)?.name ?? code;
  }

  invalid(name: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.dirty || c.touched);
  }

  formatCurrency(n: number): string {
    if (n >= 1_000_000) return 'RWF ' + (n / 1_000_000).toFixed(1) + 'M';
    if (n >= 1_000) return 'RWF ' + (n / 1_000).toFixed(1) + 'K';
    return 'RWF ' + n.toLocaleString();
  }

  private mask(value: string): string {
    return value.length > 4 ? `…${value.slice(-4)}` : value;
  }

  private fill(a: PayoutAccount) {
    this.method.set(a.method);
    this.form.reset({
      account_holder_name: a.account_holder_name, country: a.country,
      mobile_number: a.mobile_number, mobile_network: a.mobile_network,
      bank_name: a.bank_name, account_number: a.account_number, swift_code: a.swift_code,
    });
    this.country.set(a.country);
  }

  private countryOptions(): { code: string; name: string }[] {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([this.language.currentLang(), 'en'], { type: 'region' });
    } catch { /* fall back to the codes */ }
    return COUNTRIES.map(code => ({ code, name: names?.of(code) ?? code }));
  }
}
