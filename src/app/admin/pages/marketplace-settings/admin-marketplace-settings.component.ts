import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ToastService } from '../../../shared/services/toast.service';
import { apiErrorMessage, firstFieldError } from '../../../shared/utils/api-error';
import { AdminInfoComponent } from '../../shared/components/admin-info.component';
import { AdminSectionTabsComponent } from '../../shared/components/admin-section-tabs.component';
import {
  AdminMarketplaceService, MarketplaceSettings, MarketplaceSettingsPayload,
} from '../../services/admin-marketplace.service';

@Component({
  selector: 'app-admin-marketplace-settings',
  standalone: true,
  imports: [AdminInfoComponent, CommonModule, ReactiveFormsModule, RouterLink, TranslatePipe, AdminSectionTabsComponent],
  templateUrl: './admin-marketplace-settings.component.html',
  styleUrl: '../../shared/styles/admin-settings.scss',
})
export class AdminMarketplaceSettingsComponent implements OnInit {
  private readonly svc = inject(AdminMarketplaceService);
  private readonly fb  = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private savedValues = '';

  loading = signal(true);
  /** The form is only shown once the real values loaded, so defaults can never overwrite them. */
  loadFailed = signal(false);
  saving  = signal(false);
  serverError = signal<string | null>(null);

  updatedAt: string | null = null;

  form = this.fb.group({
    actor_membership_fee:     [null as number | null, [Validators.required, Validators.min(1)]],
    producer_full_plan_fee:   [null as number | null, [Validators.required, Validators.min(1)]],
    producer_view_plan_fee:   [null as number | null, [Validators.required, Validators.min(1)]],
    casting_announcement_fee: [null as number | null, [Validators.required, Validators.min(1)]],
    talent_video_max_mb:      [null as number | null, [Validators.required, Validators.min(1), Validators.max(4096)]],
    talent_video_max_seconds: [null as number | null, [Validators.required, Validators.min(10), Validators.max(3600)]],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.svc.getSettings().subscribe({
      next: (s: MarketplaceSettings) => {
        this.apply(s);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadFailed.set(true);
      },
    });
  }

  save(): void {
    if (!this.canSave) return;
    this.saving.set(true);
    this.serverError.set(null);

    const payload = this.form.getRawValue() as MarketplaceSettingsPayload;
    this.svc.updateSettings(payload).subscribe({
      next: (s: MarketplaceSettings) => {
        this.apply(s);
        this.saving.set(false);
        this.toast.success('admin.marketplaceSettings.saved');
      },
      error: (err: unknown) => {
        this.saving.set(false);
        const message = firstFieldError(err) ?? apiErrorMessage(err) ?? 'admin.marketplaceSettings.saveFailed';
        this.serverError.set(message);
        this.toast.error(message);
      },
    });
  }

  get canSave(): boolean {
    return !this.loading() && !this.loadFailed() && !this.saving() && this.form.valid
      && JSON.stringify(this.form.getRawValue()) !== this.savedValues;
  }

  fieldError(name: string): boolean {
    const c = this.form.get(name);
    return !!(c && c.invalid && (c.dirty || c.touched));
  }

  private apply(s: MarketplaceSettings): void {
    this.form.reset({
      actor_membership_fee: s.actor_membership_fee,
      producer_full_plan_fee: s.producer_full_plan_fee,
      producer_view_plan_fee: s.producer_view_plan_fee,
      casting_announcement_fee: s.casting_announcement_fee,
      talent_video_max_mb: s.talent_video_max_mb,
      talent_video_max_seconds: s.talent_video_max_seconds,
    });
    this.savedValues = JSON.stringify(this.form.getRawValue());
    this.updatedAt = s.updated_at;
  }
}
