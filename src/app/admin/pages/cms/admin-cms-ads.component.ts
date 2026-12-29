import { ToastService } from '../../../shared/services/toast.service';
import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminCmsService } from '../../services/admin-cms.service';
import { AD_PLACEMENTS, AdCreativeType, AdPlacement, AdminAd, AdminAdPayload } from '../../../shared/models/cms.interface';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { AdPerformanceComponent } from '../reports/ad-performance/ad-performance.component';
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
  if (!String(control.value ?? '').trim()) return null;
  try {
    const url = new URL(String(control.value).trim());
    return ['http:', 'https:'].includes(url.protocol) && !!url.hostname && !url.username && !url.password ? null : { url: true };
  } catch { return { url: true }; }
};
const NON_BLANK = (control: AbstractControl): ValidationErrors | null => String(control.value ?? '').trim() ? null : { required: true };
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_BANNER_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;

const KIGALI_OFFSET = '+02:00';
const KIGALI_FORMAT = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Africa/Kigali', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
function toKigaliInput(iso: string): string {
  return KIGALI_FORMAT.format(new Date(iso)).replace(' ', 'T');
}

type ExtraMedia = 'poster' | 'mobile_creative';

@Component({
  selector: 'app-admin-cms-ads',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [AdPerformanceComponent, ModalBackdropDirective, CommonModule, ReactiveFormsModule, TranslatePipe, CmsTabsComponent, AdminSectionTabsComponent],
  templateUrl: './admin-cms-ads.component.html',
  styleUrls: ['../movies/admin-movies.component.scss', './admin-cms.scss', './admin-cms-ads.component.scss'],
})
export class AdminCmsAdsComponent implements OnInit, OnDestroy {
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);
  private readonly cms = inject(AdminCmsService);
  private readonly route = inject(ActivatedRoute);

  readonly previewUrl = signal<string | null>(null);
  readonly dimensions = signal<{ width: number; height: number } | null>(null);
  readonly validating = signal(false);
  readonly dragging = signal(false);
  readonly busyAd = signal<number | null>(null);
  readonly deleting = signal(false);
  readonly failedThumbnails = signal<ReadonlySet<string>>(new Set());
  readonly extraMedia = signal<Partial<Record<ExtraMedia, { file: File; url: string }>>>({});
  readonly extraErrors = signal<Partial<Record<ExtraMedia, string>>>({});
  readonly checkingExtra = signal(0);
  private extraVersion = 0;

  onThumbnailError(url: string): void {
    this.failedThumbnails.update(urls => new Set([...urls, url]));
  }
  private localPreview: string | null = null;
  private imageVersion = 0;

  readonly placements = AD_PLACEMENTS;
  readonly placementFilter = signal<AdPlacement | ''>('');
  readonly statusFilter = signal('');
  readonly query = signal('');
  readonly filteredAds = computed(() => {
    const query = this.query().trim().toLowerCase();
    const placement = this.placementFilter();
    const status = this.statusFilter();
    return this.ads().filter(ad =>
      (!query || `${ad.name} ${ad.advertiser_name || ''}`.toLowerCase().includes(query)) &&
      (!placement || (ad.placements ?? [ad.placement]).includes(placement)) &&
      (!status || this.statusKey(ad) === status));
  });
  readonly showPerformance = signal(false);

  ads          = signal<AdminAd[]>([]);
  loading      = signal(true);
  error        = signal<string | null>(null);
  editorOpen   = signal(false);
  editing      = signal<AdminAd | null>(null);
  creative     = signal<File | null>(null);
  creativeError = signal<string | null>(null);
  saving       = signal(false);
  readonly uploadProgress = signal<number | null>(null);
  saveError    = signal<string | null>(null);
  fieldErrs    = signal<Record<string, string>>({});
  confirmDelete = signal<AdminAd | null>(null);

  form = this.fb.nonNullable.group({
    name:       ['', [Validators.required, NON_BLANK, Validators.maxLength(255)]],
    advertiser_name: ['', Validators.maxLength(255)],
    creative_type: ['image' as AdCreativeType],
    headline: ['', Validators.maxLength(100)],
    description: ['', Validators.maxLength(280)],
    cta_label: ['', Validators.maxLength(40)],
    target_url: ['', [TARGET_URL, Validators.maxLength(500)]],
    placements: [['home_banner'] as AdPlacement[], Validators.required],
    is_draft: [true],
    display_duration: [0, [Validators.required, Validators.min(0), Validators.max(120)]],
    frequency_limit: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    starts_at:  ['', Validators.required],
    ends_at:    ['', Validators.required],
    is_active:  [true],
    priority:   [0, [Validators.required, Validators.min(0), Validators.max(32767)]],
  }, { validators: endsAfterStarts });

  ngOnInit(): void {
    const placement = this.route.snapshot.queryParamMap.get('placement');
    if (AD_PLACEMENTS.includes(placement as AdPlacement)) this.placementFilter.set(placement as AdPlacement);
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
    this.form.reset();
    this.openEditor();
  }

  edit(ad: AdminAd): void {
    if (this.saving() || this.busyAd() === ad.id) return;
    this.editing.set(ad);
    this.form.reset({
      name: ad.name, target_url: ad.target_url,
      starts_at: toKigaliInput(ad.starts_at), ends_at: toKigaliInput(ad.ends_at),
      is_active: ad.is_active, priority: ad.priority, is_draft: !!ad.is_draft,
      advertiser_name: ad.advertiser_name ?? '', creative_type: ad.creative_type ?? 'image',
      headline: ad.headline ?? '', description: ad.description ?? '', cta_label: ad.cta_label ?? '',
      placements: ad.placements ?? [ad.placement], display_duration: ad.display_duration ?? 0,
      frequency_limit: ad.frequency_limit ?? 0,
    });
    this.openEditor();
  }

  closeEditor(): void {
    if (this.saving()) return;
    this.resetCreative();
    this.resetExtras();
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
    const video = this.form.controls.creative_type.value === 'video';
    if (video ? (file.type !== 'video/mp4' && (file.type || !/\.mp4$/i.test(file.name))) : !IMAGE_TYPES.includes(file.type)) {
      this.creativeError.set('admin.cms.adMediaTypeError');
      return;
    }
    const limit = video ? MAX_VIDEO_BYTES : MAX_BANNER_BYTES;
    if (!file.size || file.size > limit) {
      this.creativeError.set(video ? 'admin.cms.adVideoLimit' : 'admin.cms.adImageLimit');
      return;
    }
    const version = this.imageVersion;
    this.validating.set(true);
    const url = URL.createObjectURL(file);
    try {
      const dimensions = video ? await this.readVideo(url) : await this.readImage(url);
      if (version !== this.imageVersion) { URL.revokeObjectURL(url); return; }
      if (!dimensions.width || !dimensions.height || dimensions.width > 4096 || dimensions.height > 4096) {
        throw new Error('Invalid dimensions');
      }
      this.localPreview = url;
      this.creative.set(file);
      this.dimensions.set(dimensions);
      this.previewUrl.set(url);
    } catch {
      URL.revokeObjectURL(url);
      if (version === this.imageVersion) this.creativeError.set('admin.cms.adMediaInvalid');
    } finally {
      if (version === this.imageVersion) this.validating.set(false);
    }
  }

  private async readImage(url: string): Promise<{ width: number; height: number }> {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight };
  }

  private readVideo(url: string): Promise<{ width: number; height: number }> {
    const video = document.createElement('video');
    video.preload = 'metadata';
    return new Promise((resolve, reject) => {
      const finish = () => {
        const dimensions = { width: video.videoWidth, height: video.videoHeight };
        const valid = Number.isFinite(video.duration) && video.duration > 0 && video.duration <= 60;
        clearTimeout(timeout);
        video.onloadedmetadata = video.onerror = null;
        video.removeAttribute('src');
        video.load();
        if (valid) resolve(dimensions);
        else reject(new Error('Invalid video'));
      };
      const timeout = setTimeout(finish, 8000);
      video.onloadedmetadata = video.onerror = finish;
      video.src = url;
    });
  }

  clearCreative(): void {
    if (this.saving()) return;
    this.resetCreative();
    this.creativeError.set(null);
  }

  onCreativeTypeChange(): void {
    this.clearCreative();
    this.resetExtras();
  }

  extraPreview(field: ExtraMedia): string | null {
    const existing = this.editing();
    const existingUrl = field === 'poster' ? existing?.poster_url : existing?.mobile_creative_url;
    return this.extraMedia()[field]?.url || ((existing?.creative_type ?? 'image') ===
      this.form.controls.creative_type.value ? existingUrl ?? null : null);
  }

  async selectExtra(event: Event, field: ExtraMedia): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.saving() || this.checkingExtra()) return;
    const video = field === 'mobile_creative' && this.form.controls.creative_type.value === 'video';
    this.extraErrors.update(errors => ({ ...errors, [field]: undefined }));
    if (video ? (file.type !== 'video/mp4' && (file.type || !/\.mp4$/i.test(file.name))) : !IMAGE_TYPES.includes(file.type)) {
      this.extraErrors.update(errors => ({ ...errors, [field]: 'admin.cms.adMediaTypeError' }));
      return;
    }
    if (!file.size || file.size > (video ? MAX_VIDEO_BYTES : MAX_BANNER_BYTES)) {
      this.extraErrors.update(errors => ({ ...errors, [field]: video ? 'admin.cms.adVideoLimit' : 'admin.cms.adImageLimit' }));
      return;
    }
    const version = ++this.extraVersion;
    this.checkingExtra.set(version);
    const url = URL.createObjectURL(file);
    try {
      const { width, height } = video ? await this.readVideo(url) : await this.readImage(url);
      if (!width || !height || width > 4096 || height > 4096) throw new Error('Invalid dimensions');
      if (this.checkingExtra() !== version) { URL.revokeObjectURL(url); return; }
      this.clearExtra(field);
      this.extraMedia.update(media => ({ ...media, [field]: { file, url } }));
      this.fieldErrs.update(errors => ({ ...errors, [field]: '' }));
    } catch {
      URL.revokeObjectURL(url);
      if (this.checkingExtra() === version) this.extraErrors.update(errors => ({ ...errors, [field]: 'admin.cms.adMediaInvalid' }));
    } finally {
      if (this.checkingExtra() === version) this.checkingExtra.set(0);
    }
  }

  clearExtra(field: ExtraMedia): void {
    const asset = this.extraMedia()[field];
    if (asset) URL.revokeObjectURL(asset.url);
    this.extraMedia.update(media => ({ ...media, [field]: undefined }));
    this.extraErrors.update(errors => ({ ...errors, [field]: undefined }));
  }

  private resetExtras(): void {
    this.checkingExtra.set(0);
    this.clearExtra('poster');
    this.clearExtra('mobile_creative');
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
    const existing = this.editing();
    this.previewUrl.set(existing && (existing.creative_type ?? 'image') === this.form.controls.creative_type.value
      ? existing.creative_url : null);
    this.validating.set(false);
  }

  statusKey(ad: AdminAd): string {
    if (ad.is_draft) return 'statusDraft';
    if (new Date(ad.ends_at).getTime() <= Date.now()) return 'statusEnded';
    if (!ad.is_active) return 'statusPaused';
    if (new Date(ad.starts_at).getTime() > Date.now()) return 'statusScheduled';
    return 'statusActive';
  }

  toggleActive(ad: AdminAd): void {
    if (this.busyAd() !== null || this.saving() || this.editorOpen()) return;
    this.busyAd.set(ad.id);
    this.error.set(null);
    this.cms.setAdActive(ad.id, !ad.is_active).subscribe({
      next: updated => { this.ads.update(rows => rows.map(row => row.id === ad.id ? updated : row)); this.busyAd.set(null); this.toast.success('admin.cms.adSaved'); },
      error: () => { this.busyAd.set(null); this.toast.error('admin.cms.saveFailed'); },
    });
  }

  ngOnDestroy(): void {
    this.resetCreative();
    this.resetExtras();
  }

  save(): void {
    if (this.saving() || this.validating() || this.checkingExtra()) return;
    this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    const existing = this.editing();
    const replacement = !!existing?.creative_url && (existing.creative_type ?? 'image') !== v.creative_type;
    const isNew = replacement || (!existing?.creative_url && (!v.is_draft || v.creative_type === 'video'));
    if (isNew && !this.creative() && !this.creativeError()) this.creativeError.set('admin.cms.creativeRequired');
    if (this.form.invalid || (isNew && !this.creative()) || this.creativeError() || Object.values(this.extraErrors()).some(Boolean)) return;
    if (v.creative_type === 'video' && (!existing || replacement || this.creative() || this.extraMedia().mobile_creative) &&
        !this.extraPreview('poster')) {
      this.fieldErrs.update(errors => ({ ...errors, poster: 'admin.cms.adPosterRequired' }));
      return;
    }

    const payload: AdminAdPayload = {
      ...v,
      placement: v.placements[0],
      name: v.name.trim(),
      target_url: v.target_url.trim(),
      starts_at: new Date(v.starts_at + KIGALI_OFFSET).toISOString(),
      ends_at: new Date(v.ends_at + KIGALI_OFFSET).toISOString(),
      creative: this.creative(),
      poster: this.extraMedia().poster?.file,
      mobile_creative: this.extraMedia().mobile_creative?.file,
    };
    const current = this.editing();
    const progress = (percent: number) => this.uploadProgress.set(percent);
    const req = current ? this.cms.updateAd(current.id, payload, progress) : this.cms.createAd(payload, progress);

    this.saving.set(true);
    this.uploadProgress.set(null);
    this.saveError.set(null);
    this.fieldErrs.set({});
    req.subscribe({
      next: () => { this.saving.set(false); this.closeEditor(); this.toast.success('admin.cms.adSaved'); this.load(); },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        const fe = fieldErrors(err);
        this.fieldErrs.set(fe);
        this.toast.error('admin.cms.saveFailed');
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
      error: () => {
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
    this.resetExtras();
    this.creativeError.set(null);
    this.saveError.set(null);
    this.fieldErrs.set({});
    this.editorOpen.set(true);
  }
}
