import { ToastService } from '../../../shared/services/toast.service';
import { AfterViewInit, Component, DestroyRef, ElementRef, ViewChild, inject, OnInit, signal, computed, Input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, catchError, exhaustMap, finalize, of, takeUntil, timeout, timer } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import {
  ProducerService, ProducerWallet, ProducerPayouts, PayoutAccount, PayoutMethod, ProducerWithdrawal,
} from '../../services/producer.service';
import { apiErrorMessage, firstFieldError } from '../../../shared/utils/api-error';
import { LanguageService } from '../../../core/services/language.service';

const STATUS_POLL_MS = 3000;
const STATUS_LOOKUP_TIMEOUT_MS = 6000;
const STATUS_TRACKING_MS = 30000;

const MOBILE_MONEY_COUNTRIES: readonly string[] = [
  'RW', 'UG', 'KE', 'TZ', 'BI', 'CD', 'ET', 'ZM', 'MW', 'ZA', 'NG', 'GH', 'SN', 'CI', 'CM',
  'EG', 'MA', 'AE', 'US', 'CA', 'GB', 'IE', 'FR', 'BE', 'NL', 'DE', 'CH', 'SE', 'NO', 'DK',
  'IT', 'ES', 'PT', 'PL', 'AU', 'NZ', 'IN', 'CN', 'JP',
];
/** Officially assigned ISO 3166-1 alpha-2 codes. */
const BANK_COUNTRIES: readonly string[] = [
  'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AS', 'AT', 'AU', 'AW', 'AX', 'AZ',
  'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS', 'BT', 'BV', 'BW', 'BY', 'BZ',
  'CA', 'CC', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO', 'CR', 'CU', 'CV', 'CW', 'CX', 'CY', 'CZ',
  'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ', 'EC', 'EE', 'EG', 'EH', 'ER', 'ES', 'ET',
  'FI', 'FJ', 'FK', 'FM', 'FO', 'FR', 'GA', 'GB', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL', 'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 'GT', 'GU', 'GW', 'GY',
  'HK', 'HM', 'HN', 'HR', 'HT', 'HU', 'ID', 'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IR', 'IS', 'IT',
  'JE', 'JM', 'JO', 'JP', 'KE', 'KG', 'KH', 'KI', 'KM', 'KN', 'KP', 'KR', 'KW', 'KY', 'KZ',
  'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV', 'LY',
  'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MH', 'MK', 'ML', 'MM', 'MN', 'MO', 'MP', 'MQ', 'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ',
  'NA', 'NC', 'NE', 'NF', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU', 'NZ', 'OM',
  'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PW', 'PY', 'QA',
  'RE', 'RO', 'RS', 'RU', 'RW', 'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV', 'SX', 'SY', 'SZ',
  'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ',
  'UA', 'UG', 'UM', 'US', 'UY', 'UZ', 'VA', 'VC', 'VE', 'VG', 'VI', 'VN', 'VU', 'WF', 'WS', 'YE', 'YT', 'ZA', 'ZM', 'ZW',
];
const MOBILE_NETWORKS = ['MTN', 'Airtel', 'M-Pesa', 'Orange Money', 'Vodacom'] as const;

/** Available earnings can be withdrawn to the saved Mobile Money account. */
@Component({
  selector: 'app-producer-wallet',
  imports: [TranslatePipe, CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './producer-wallet.component.html',
  styleUrl: './producer-wallet.component.scss'
})
export class ProducerWalletComponent implements OnInit, AfterViewInit {
  private readonly toast = inject(ToastService);
  @Input() mode: 'full' | 'dashboard' | 'billing' = 'full';
  @ViewChild('withdrawalDialog') private withdrawalDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('withdrawalResult') set withdrawalResult(ref: ElementRef<HTMLElement> | undefined) {
    if (ref) queueMicrotask(() => { if (ref.nativeElement.isConnected) ref.nativeElement.focus(); });
  }
  private readonly route = inject(ActivatedRoute);
  private openFromDashboard = false;
  private readonly producerService = inject(ProducerService);
  private readonly language = inject(LanguageService);
  private readonly fb = inject(FormBuilder);
  private readonly destroy = inject(DestroyRef);
  private statusSubscription?: Subscription;

  wallet = signal<ProducerWallet | null>(null);
  payouts = signal<ProducerPayouts | null>(null);
  isLoading = signal(true);
  loadError = signal('');
  isSaving = signal(false);
  editing = signal(false);
  apiError = signal('');
  withdrawing = signal(false);
  withdrawalMessage = signal('');
  withdrawalError = signal('');
  readonly withdrawalReceipt = signal<{ transfer: ProducerWithdrawal; destination: string; holder: string } | null>(null);
  readonly withdrawalTracking = signal<'idle' | 'polling' | 'delayed'>('idle');
  readonly withdrawalState = computed(() => {
    const status = this.withdrawalReceipt()?.transfer.status.toLowerCase();
    return status === 'completed' ? 'completed' : status === 'failed' || status === 'rejected' ? 'failed' : 'processing';
  });
  private statusUnavailable = false;
  amount = this.fb.nonNullable.control(1, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]);
  private withdrawalRequest: { amount: number; id: string } | null = null;
  canWithdraw = computed(() => !!this.wallet() && this.wallet()!.wallet_balance > 0 &&
    this.account()?.method === 'mobile_money' && this.account()?.country === 'RW' && !this.editing());

  method = signal<PayoutMethod>('mobile_money');
  isBank = computed(() => this.method() === 'bank');
  account = computed(() => this.payouts()?.account ?? null);
  readonly countries = computed(() => this.countryOptions());
  readonly mobileNetworks = MOBILE_NETWORKS;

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

  constructor() { this.destroy.onDestroy(() => this.stopWithdrawalTracking()); }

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
    this.stopWithdrawalTracking();
    this.withdrawalError.set('');
    this.withdrawalMessage.set('');
    this.withdrawalReceipt.set(null);
    if (!this.withdrawalRequest) this.amount.setValue(this.wallet()!.wallet_balance);
    if (!this.withdrawalDialog?.nativeElement.open) this.withdrawalDialog?.nativeElement.showModal();
  }

  closeWithdrawal(event?: Event) {
    if (this.withdrawing()) { event?.preventDefault(); return; }
    this.stopWithdrawalTracking();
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
    if (this.withdrawing() || this.withdrawalReceipt()) return;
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
    const destination = this.accountSummary(this.account()!);
    const holder = this.account()!.account_holder_name;
    this.producerService.withdraw(amount, this.withdrawalRequest.id).pipe(timeout(STATUS_TRACKING_MS), takeUntilDestroyed(this.destroy)).subscribe({
      next: result => {
        this.withdrawing.set(false);
        this.withdrawalRequest = null;
        this.withdrawalReceipt.set({
          transfer: result,
          destination: result.momo_number ? `${result.momo_provider || this.account()?.mobile_network || ''} · ${this.mask(result.momo_number)}` : destination,
          holder: result.account_holder_name || holder,
        });
        this.updateWithdrawalMessage();
        this.load();
        if (this.withdrawalState() === 'processing') this.startWithdrawalTracking(result.id);
      },
      error: (err: unknown) => {
        this.withdrawing.set(false);
        // Retain the request identifier: retrying an uncertain response must not resend funds.
        this.withdrawalError.set(apiErrorMessage(err) ?? 'wallet.withdraw.error');
      },
    });
  }

  private updateWithdrawalMessage(): void {
    this.withdrawalMessage.set(this.withdrawalState() === 'failed' ? 'wallet.withdraw.failed' :
      this.withdrawalState() === 'completed' ? 'wallet.withdraw.completed' : 'wallet.withdraw.processing');
  }

  private stopWithdrawalTracking(): void {
    this.withdrawalTracking.set('idle');
    this.statusSubscription?.unsubscribe();
    this.statusSubscription = undefined;
  }

  private startWithdrawalTracking(id: number): void {
    this.stopWithdrawalTracking();
    if (!this.withdrawalDialog?.nativeElement.open) return;
    this.statusUnavailable = false;
    this.withdrawalTracking.set('polling');
    this.statusSubscription = timer(STATUS_POLL_MS, STATUS_POLL_MS).pipe(
      // Ignore ticks while a lookup is in flight; never overlap requests.
      exhaustMap(() => this.producerService.getWithdrawal(id).pipe(
        timeout(STATUS_LOOKUP_TIMEOUT_MS),
        catchError(() => { this.statusUnavailable = true; return of(null); }),
      )),
      takeUntil(timer(STATUS_TRACKING_MS)),
      finalize(() => {
        if (this.withdrawalTracking() === 'polling' && this.withdrawalState() === 'processing') {
          this.withdrawalTracking.set('delayed');
          this.withdrawalMessage.set(this.statusUnavailable ? 'payoutUi.statusUnavailable' : 'payoutUi.stillProcessing');
        }
      }),
    ).subscribe(transfer => {
      if (!transfer || transfer.id !== id) { this.statusUnavailable = true; return; }
      this.statusUnavailable = false;
      this.withdrawalReceipt.update(receipt => receipt && receipt.transfer.id === id ? { ...receipt, transfer } : receipt);
      this.updateWithdrawalMessage();
      if (this.withdrawalState() !== 'processing') {
        this.stopWithdrawalTracking();
        this.load();
      }
    });
  }

  setMethod(method: PayoutMethod) {
    this.method.set(method);
    if (!this.countries().some(option => option.code === this.country())) {
      this.form.controls.country.setValue('RW');
    }
  }

  edit() {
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
    this.apiError.set('');
    const payload: PayoutAccount = { ...v, method: this.method() };
    this.producerService.savePayoutAccount(payload).subscribe({
      next: (account) => {
        this.isSaving.set(false);
        this.payouts.update(p => p ? { ...p, account } : p);
        this.fill(account);
        this.editing.set(false);
        this.toast.success('wallet.payouts.form.saved');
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
    return this.countries().find(c => c.code === code)?.name ?? code;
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
    const lang = this.language.currentLang();
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([lang, 'en'], { type: 'region' });
    } catch { /* fall back to the codes */ }
    const codes = this.isBank() ? BANK_COUNTRIES : MOBILE_MONEY_COUNTRIES;
    const saved = this.account();
    const includeSaved = saved?.method === this.method() && !codes.includes(saved.country);
    const options = (includeSaved ? [...codes, saved.country] : codes)
      .map(code => ({ code, name: names?.of(code) ?? code }));
    if (this.isBank()) {
      options.sort((a, b) => Number(b.code === 'RW') - Number(a.code === 'RW')
        || a.name.localeCompare(b.name, lang));
    }
    return options;
  }
}
