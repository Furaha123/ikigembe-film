import { ToastService } from '../../../shared/services/toast.service';
import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminCmsService } from '../../services/admin-cms.service';
import { AD_PLACEMENTS, AdPlacement, AdminAd, AdminAdPayload } from '../../../shared/models/cms.interface';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { CmsTabsComponent } from './cms-tabs.component';
import { fieldErrors } from './admin-cms-pages.component';
import { AdminSectionTabsComponent } from '../../shared/components/admin-section-tabs.component';

import { ModalBackdropDirective } from '../../../shared/directives/modal-backdrop.directive';
/** Group validator: the campaign must end after it starts. */
export function endsAfterStarts(group: AbstractControl): ValidationErrors | null {
  const { starts_at, ends_at } = group.value as { starts_at: string; ends_at: string };
  if (!starts_at || !ends_at) return null;
  return new Date(ends_at).getTime() > new Date(starts_at).getTime() ? null : { endsBeforeStart: true };
}

const TARGET_URL = (control: AbstractControl): ValidationErrors | null => {
  try {
    const url = new URL(String(control.value).trim());
    return ['http:', 'https:'].includes(url.protocol) && !!url.hostname ? null : { url: true };
  } catch { return { url: true }; }
};
const NON_BLANK = (control: AbstractControl): ValidationErrors | null => String(control.value ?? '').trim() ? null : { required: true };
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_BANNER_BYTES = 5 * 1024 * 1024;
/** Allow a 10% deviation from the recommended 3:1 banner ratio. */
export const BANNER_ASPECT_RATIO = 3;
export const BANNER_RATIO_TOLERANCE = 0.1;

/** `datetime-local` value (local time) for an ISO timestamp. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

@Component({
  selector: 'app-admin-cms-ads',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [ModalBackdropDirective, CommonModule, ReactiveFormsModule, TranslatePipe, CmsTabsComponent, AdminSectionTabsComponent],
  templateUrl: './admin-cms-ads.component.html',
  styleUrls: ['../movies/admin-movies.component.scss', './admin-cms.scss', './admin-cms-ads.component.scss'],
})
export class AdminCmsAdsComponent implements OnInit, OnDestroy {
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);
  private readonly cms = inject(AdminCmsService);

  readonly previewUrl = signal<string | null>(null);
  readonly dimensions = signal<{ width: number; height: number } | null>(null);
  readonly validating = signal(false);
  readonly dragging = signal(false);
  readonly busyAd = signal<number | null>(null);
  readonly deleting = signal(false);
  readonly failedThumbnails = signal<ReadonlySet<string>>(new Set());

  onThumbnailError(url: string): void {
    this.failedThumbnails.update(urls => new Set([...urls, url]));
  }
  private localPreview: string | null = null;
  private imageVersion = 0;

  readonly placements = AD_PLACEMENTS;

  ads          = signal<AdminAd[]>([]);
  loading      = signal(true);
  error        = signal<string | null>(null);
  editorOpen   = signal(false);
  editing      = signal<AdminAd | null>(null);
  creative     = signal<File | null>(null);
  creativeError = signal<string | null>(null);
  saving       = signal(false);
  saveError    = signal<string | null>(null);
  fieldErrs    = signal<Record<string, string>>({});
  confirmDelete = signal<AdminAd | null>(null);

  form = this.fb.nonNullable.group({
    name:       ['', [Validators.required, NON_BLANK, Validators.maxLength(255)]],
    target_url: ['', [Validators.required, TARGET_URL, Validators.maxLength(500)]],
    placement:  ['home_banner' as AdPlacement, [Validators.required, (control: AbstractControl) => AD_PLACEMENTS.includes(control.value) ? null : { placement: true }]],
    starts_at:  ['', Validators.required],
    ends_at:    ['', Validators.required],
    is_active:  [true],
    priority:   [0, [Validators.required, Validators.min(0), Validators.max(32767)]],
  }, { validators: endsAfterStarts });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.cms.listAds().subscribe({
      next: (list) => { this.ads.set(list); this.loading.set(false); },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err) ?? 'admin.cms.loadFailed');
      },
    });
  }

  openNew(): void {
    if (this.saving()) return;
    this.editing.set(null);
    this.form.reset({ name: '', target_url: '', placement: 'home_banner', starts_at: '', ends_at: '', is_active: true, priority: 0 });
    this.openEditor();
  }

  edit(ad: AdminAd): void {
    if (this.saving() || this.busyAd() === ad.id) return;
    this.editing.set(ad);
    this.form.reset({
      name: ad.name, target_url: ad.target_url, placement: ad.placement,
      starts_at: toLocalInput(ad.starts_at), ends_at: toLocalInput(ad.ends_at),
      is_active: ad.is_active, priority: ad.priority,
    });
    this.openEditor();
  }

  closeEditor(): void {
    if (this.saving()) return;
    this.resetCreative();
    this.editorOpen.set(false);
  }

  onCreative(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) void this.selectCreative(file);
    input.value = '';
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.saving()) this.dragging.set(true);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    if (this.saving()) return;
    const files = event.dataTransfer?.files;
    if (!files?.length) return;
    if (files.length !== 1) {
      this.creativeError.set('admin.cms.bannerOneFile');
      return;
    }
    void this.selectCreative(files[0]);
  }

  async selectCreative(file: File): Promise<void> {
    if (this.saving()) return;
    this.resetCreative();
    this.creativeError.set(null);
    if (!IMAGE_TYPES.includes(file.type)) { this.creativeError.set('admin.cms.bannerFormat'); return; }
    if (!file.size || file.size > MAX_BANNER_BYTES) { this.creativeError.set('admin.cms.bannerSize'); return; }
    const version = this.imageVersion;
    this.validating.set(true);
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (version !== this.imageVersion) { URL.revokeObjectURL(url); return; }
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('Invalid image');
      this.localPreview = url;
      this.creative.set(file);
      this.dimensions.set({ width: image.naturalWidth, height: image.naturalHeight });
      this.previewUrl.set(url);
      const ratio = image.naturalWidth / image.naturalHeight;
      if (Math.abs(ratio - BANNER_ASPECT_RATIO) > BANNER_ASPECT_RATIO * BANNER_RATIO_TOLERANCE) {
        this.creativeError.set('admin.cms.bannerAspectRatio');
      }
    } catch {
      URL.revokeObjectURL(url);
      if (version === this.imageVersion) this.creativeError.set('admin.cms.bannerUnreadable');
    } finally {
      if (version === this.imageVersion) this.validating.set(false);
    }
  }

  clearCreative(): void {
    if (this.saving()) return;
    this.resetCreative();
    this.creativeError.set(null);
  }

  fileSize(bytes: number): string {
    return bytes >= 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(2) + ' MB' : Math.ceil(bytes / 1024) + ' KB';
  }

  private resetCreative(): void {
    this.imageVersion++;
    if (this.localPreview) URL.revokeObjectURL(this.localPreview);
    this.localPreview = null;
    this.creative.set(null);
    this.dimensions.set(null);
    this.previewUrl.set(this.editing()?.creative_url ?? null);
    this.validating.set(false);
  }

  statusKey(ad: AdminAd): string {
    if (!ad.is_active) return 'statusPaused';
    if (new Date(ad.ends_at).getTime() <= Date.now()) return 'statusEnded';
    if (new Date(ad.starts_at).getTime() > Date.now()) return 'statusScheduled';
    return 'statusActive';
  }

  toggleActive(ad: AdminAd): void {
    if (this.busyAd() !== null || this.saving() || this.editorOpen()) return;
    this.busyAd.set(ad.id);
    this.error.set(null);
    this.cms.updateAd(ad.id, { ...ad, is_active: !ad.is_active, creative: null }).subscribe({
      next: updated => { this.ads.update(rows => rows.map(row => row.id === ad.id ? updated : row)); this.busyAd.set(null); this.toast.success('admin.cms.adSaved'); },
      error: (err: HttpErrorResponse) => { this.busyAd.set(null); this.toast.error('admin.cms.saveFailed'); },
    });
  }

  ngOnDestroy(): void { this.resetCreative(); }

  save(): void {
    if (this.saving() || this.validating()) return;
    this.form.markAllAsTouched();
    const isNew = !this.editing()?.creative_url;
    if (isNew && !this.creative() && !this.creativeError()) this.creativeError.set('admin.cms.creativeRequired');
    if (this.form.invalid || (isNew && !this.creative()) || this.creativeError()) return;

    const v = this.form.getRawValue();
    const payload: AdminAdPayload = {
      ...v,
      name: v.name.trim(),
      target_url: v.target_url.trim(),
      starts_at: new Date(v.starts_at).toISOString(),
      ends_at: new Date(v.ends_at).toISOString(),
      creative: this.creative(),
    };
    const current = this.editing();
    const req = current ? this.cms.updateAd(current.id, payload) : this.cms.createAd(payload);

    this.saving.set(true);
    this.saveError.set(null);
    this.fieldErrs.set({});
    req.subscribe({
      next: () => { this.saving.set(false); this.closeEditor(); this.toast.success('admin.cms.adSaved'); this.load(); },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        const fe = fieldErrors(err);
        this.fieldErrs.set(fe);
        if (!Object.keys(fe).length) this.saveError.set(apiErrorMessage(err) ?? 'admin.cms.saveFailed');
      },
    });
  }

  remove(): void {
    const ad = this.confirmDelete();
    if (!ad || this.deleting()) return;
    this.deleting.set(true);
    this.cms.deleteAd(ad.id).subscribe({
      next: () => { this.deleting.set(false); this.confirmDelete.set(null); this.toast.success('feedback.adDeleted'); this.load(); },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.confirmDelete.set(null);
        this.toast.error('admin.cms.deleteFailed');
      },
    });
  }

  invalid(name: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[name];
    return c.invalid && c.touched;
  }

  private openEditor(): void {
    this.resetCreative();
    this.creativeError.set(null);
    this.saveError.set(null);
    this.fieldErrs.set({});
    this.editorOpen.set(true);
  }
}
