import { ToastService } from '../../../shared/services/toast.service';
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { environment } from '../../../../environments/environment';
import { AdminSectionTabsComponent } from '../../shared/components/admin-section-tabs.component';
import { apiErrorMessage, firstFieldError } from '../../../shared/utils/api-error';

export interface PlatformSettings {
  default_film_price: number;
  single_view_window_hours: number;
  /** null until an admin sets it explicitly — finance allocation refuses to run without it. */
  tax_rate_percent: string | null;
  /** Smallest monthly producer payout (RWF); smaller amounts carry over. */
  payout_minimum: number;
  /** Day of the month (1–28) on which the previous month is closed and its payouts prepared. */
  payout_day: number;
  updated_at: string | null;
  updated_by: string | null;
}

/** Deployment switches: set in the server environment, shown read-only. */
export interface PlatformEnvironment {
  enforce_single_device_view: boolean;
  payment_gateway: string;
  payment_demo_mode: boolean;
  default_producer_percent: number;
  /** manual | demo | dpo */
  payout_provider: string;
}

const URL = `${environment.apiUrl}/admin/dashboard/platform-settings/`;

/** Admin-editable platform values (validated and audited by the API). New values never rewrite history. */
@Component({
  selector: 'app-admin-platform-settings',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, TranslatePipe, AdminSectionTabsComponent],
  templateUrl: './admin-platform-settings.component.html',
  styleUrl: '../../shared/styles/admin-settings.scss',
})
export class AdminPlatformSettingsComponent implements OnInit {
  private readonly toast = inject(ToastService);
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  private savedValues = '';

  loading = signal(true);
  loadError = signal<string | null>(null);
  saving = signal(false);
  saveError = signal<string | null>(null);
  env = signal<PlatformEnvironment | null>(null);
  meta = signal<{ updated_at: string | null; updated_by: string | null } | null>(null);

  form = this.fb.group({
    default_film_price: [null as number | null, [Validators.required, Validators.min(1)]],
    single_view_window_hours: [null as number | null, [Validators.required, Validators.min(1), Validators.max(720)]],
    tax_rate_percent: [null as number | null, [Validators.min(0), Validators.max(100)]],
    payout_minimum: [null as number | null, [Validators.required, Validators.min(0)]],
    payout_day: [null as number | null, [Validators.required, Validators.min(1), Validators.max(28)]],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.http.get<{ settings: PlatformSettings; environment: PlatformEnvironment }>(URL).subscribe({
      next: ({ settings, environment: env }) => {
        this.apply(settings);
        this.env.set(env);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.loadError.set(apiErrorMessage(err) ?? 'admin.platformSettings.loadFailed');
      },
    });
  }

  save(): void {
    if (!this.canSave) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.saveError.set(null);
    this.http.put<{ settings: PlatformSettings; environment: PlatformEnvironment }>(URL, {
      ...v,
      // An empty tax field means "not set" — never 0 by accident.
      tax_rate_percent: v.tax_rate_percent === null || (v.tax_rate_percent as unknown) === '' ? null : v.tax_rate_percent,
    }).subscribe({
      next: ({ settings, environment: env }) => {
        this.apply(settings);
        this.env.set(env);
        this.saving.set(false);
        this.toast.success('admin.platformSettings.saved');
      },
      error: (err: unknown) => {
        this.saving.set(false);
        const message = firstFieldError(err) ?? apiErrorMessage(err) ?? 'admin.platformSettings.saveFailed';
        this.saveError.set(message);
        this.toast.error(message);
      },
    });
  }

  get canSave(): boolean {
    return !this.loading() && !this.loadError() && !this.saving() && this.form.valid
      && JSON.stringify(this.form.getRawValue()) !== this.savedValues;
  }

  invalid(name: string): boolean {
    const c = this.form.get(name);
    return !!c && c.invalid && (c.dirty || c.touched);
  }

  private apply(s: PlatformSettings): void {
    this.form.reset({
      default_film_price: s.default_film_price,
      single_view_window_hours: s.single_view_window_hours,
      tax_rate_percent: s.tax_rate_percent === null ? null : Number(s.tax_rate_percent),
      payout_minimum: s.payout_minimum,
      payout_day: s.payout_day,
    });
    this.savedValues = JSON.stringify(this.form.getRawValue());
    this.meta.set({ updated_at: s.updated_at, updated_by: s.updated_by });
  }
}
