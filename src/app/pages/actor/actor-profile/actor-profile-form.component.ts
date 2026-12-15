import { Component, DestroyRef, ElementRef, EventEmitter, Input, OnChanges, Output, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { startWith } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../../core/services/auth.service';
import { ActorMarketplaceService } from '../../../shared/services/actor-marketplace.service';
import { ActorGender, ActorProfile, ActorProfilePayload } from '../../../shared/models/marketplace.interface';
import { RWANDA_PROVINCES, districtsFor } from '../../../shared/models/rwanda-locations';
import { marketplaceErrorMessage } from '../../../shared/utils/marketplace-error';
import { ToastService } from '../../../shared/services/toast.service';
import { ageOn } from '../../../shared/utils/talent-video';
import { toLocalDateString } from '../../../shared/utils/local-date';

function validBirthDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

/**
 * Create or edit the actor profile (PUT /marketplace/profile/). Used by the
 * profile page and the talent-video wizard. A new profile starts from the
 * account's name and email.
 */
@Component({
  selector: 'app-actor-profile-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, TranslatePipe],
  templateUrl: './actor-profile-form.component.html',
  styleUrls: ['../../../shared/styles/marketplace-page.scss', './actor-profile-form.component.scss'],
})
export class ActorProfileFormComponent implements OnChanges {
  private readonly fb = inject(FormBuilder);
  private readonly marketplace = inject(ActorMarketplaceService);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @Input() profile: ActorProfile | null = null;
  @Input() submitKey: string | null = null;
  @Input() showDirectorySetting = true;
  @Output() saved = new EventEmitter<ActorProfile>();

  readonly genders: ActorGender[] = ['female', 'male', 'other'];
  readonly provinces = RWANDA_PROVINCES;
  readonly today = toLocalDateString(new Date());
  readonly birthDays = Array.from({ length: 31 }, (_, index) => index + 1);
  readonly birthMonths = Array.from({ length: 12 }, (_, index) => index);
  readonly birthParts = signal({ year: '', month: '', day: '' });
  readonly photoAccept = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
  readonly photoPreview = signal('');
  readonly photoError = signal(false);
  readonly preparingPhoto = signal(false);
  readonly photoChanged = signal(false);
  readonly uploadProgress = signal<number | null>(null);
  readonly crop = signal({ zoom: 1, x: 50, y: 50 });
  readonly cropAxes = ['zoom', 'x', 'y'] as const;
  private photoImage: HTMLImageElement | null = null;
  private destroyed = false;

  saving = signal(false);
  error = signal<string | null>(null);
  fieldErrors = signal<Record<string, string>>({});

  form = this.fb.nonNullable.group({
    stage_name:    ['', [Validators.required, Validators.maxLength(150), Validators.pattern(/\S/)]],
    bio:           [''],
    gender:        ['' as ActorGender | ''],
    province:      [''],
    district:      [{ value: '', disabled: true }],
    languages:     this.fb.nonNullable.control<string[]>([]),
    skills:        this.fb.nonNullable.control<string[]>([]),
    is_listed:     [{ value: false, disabled: true }],
    date_of_birth: ['', [Validators.required, (control: AbstractControl) => {
      if (!control.value) return null;
      if (!validBirthDate(control.value)) return { invalidDate: true };
      return control.value >= this.today ? { future: true } : null;
    }]],
  });

  /** Reactive province value — bridges the FormControl observable into a Signal. */
  private readonly provinceValue = toSignal(
    this.form.controls.province.valueChanges.pipe(startWith('')),
    { initialValue: '' },
  );

  readonly dateOfBirth = toSignal(this.form.controls.date_of_birth.valueChanges, { initialValue: '' });
  readonly age = computed(() => {
    const value = this.dateOfBirth();
    return validBirthDate(value) && value < this.today ? ageOn(value) : null;
  });
  readonly directoryLocked = computed(() => (this.age() ?? -1) < 18);
  readonly tagFields = ['languages', 'skills'] as const;
  readonly tagOptions = {
    languages: ['Kinyarwanda', 'English', 'French', 'Swahili'],
    skills: ['Acting', 'Singing', 'Dancing', 'Comedy'],
  };
  private readonly languageCodes: Record<string, string> = { rw: 'kinyarwanda', en: 'english', fr: 'french', sw: 'swahili' };
  readonly showOther = { languages: signal(false), skills: signal(false) };
  readonly tagEntries = {
    languages: this.fb.nonNullable.control(''),
    skills: this.fb.nonNullable.control(''),
  };

  /** Districts available for the currently selected province. */
  readonly districts = computed(() => districtsFor(this.provinceValue() ?? ''));

  constructor() {
    this.destroyRef.onDestroy(() => { this.destroyed = true; });
  }

  ngOnChanges(): void {
    const p = this.profile;
    if (p) {
      const [year = '', month = '', day = ''] = (p.date_of_birth ?? '').split('-');
      this.birthParts.set({ year, month, day });
      this.form.patchValue({
        ...p,
        province: p.province ?? '',
        district: p.district ?? '',
      });
      this.syncDirectoryControl();
      this.syncDistrictControl();
      if (!this.photoChanged()) this.photoPreview.set(p.photo_url || p.avatar_url || '');
    } else if (this.form.pristine) {
      this.form.patchValue({ stage_name: this.auth.userName() });
    }
  }

  onProvinceChange(): void {
    this.form.controls.district.setValue('');
    this.syncDistrictControl();
  }

  private syncDistrictControl(): void {
    const district = this.form.controls.district;
    if (this.districts().length) {
      district.enable();
    } else {
      district.disable();
    }
  }

  setBirthPart(part: 'day' | 'month' | 'year', value: string): void {
    this.birthParts.update(parts => ({ ...parts, [part]: value }));
    const { year, month, day } = this.birthParts();
    const control = this.form.controls.date_of_birth;
    control.setValue(year.length === 4 && month && day ? `${year}-${month}-${day}` : '');
    control.markAsDirty();
    this.syncDirectoryControl();
  }

  setDiscoveryConsent(consent: boolean): void {
    if (!this.showDirectorySetting || this.directoryLocked()) return;
    this.form.controls.is_listed.setValue(consent);
    this.form.controls.is_listed.markAsDirty();
  }

  private syncDirectoryControl(): void {
    const visibility = this.form.controls.is_listed;
    if (this.directoryLocked()) {
      visibility.disable();
    } else {
      visibility.enable();
    }
  }

  padded(value: number): string {
    return String(value).padStart(2, '0');
  }

  toggleTag(field: 'languages' | 'skills', option: string): void {
    const control = this.form.controls[field];
    const selected = this.selectedTag(field, option);
    if (selected) {
      control.setValue(control.value.filter(value => this.tagKey(field, value) !== this.tagKey(field, option)));
    } else {
      control.setValue([...control.value, option]);
    }
    control.markAsDirty();
  }

  selectedTag(field: 'languages' | 'skills', option: string): boolean {
    return this.form.controls[field].value.some(value => this.tagKey(field, value) === this.tagKey(field, option));
  }

  customTags(field: 'languages' | 'skills'): string[] {
    return this.form.controls[field].value.filter(value =>
      !this.tagOptions[field].some(option => this.tagKey(field, option) === this.tagKey(field, value)));
  }

  private tagKey(field: 'languages' | 'skills', value: string): string {
    const key = value.trim().replace(/\s+/g, ' ').toLowerCase();
    return field === 'languages' ? (this.languageCodes[key] ?? key) : key;
  }

  async selectPhoto(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.saving() || this.preparingPhoto()) return;
    const supported = /^(image\/(jpeg|png|webp))$/.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!supported || file.size > 20 * 1024 * 1024) {
      this.photoError.set(true);
      return;
    }
    this.preparingPhoto.set(true);
    this.photoError.set(false);
    const image = new Image();
    const url = URL.createObjectURL(file);
    try {
      image.src = url;
      await image.decode();
      if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 40_000_000) throw new Error();
      if (this.destroyed) return;
      this.photoImage = image;
      this.crop.set({ zoom: 1, x: 50, y: 50 });
      this.renderCrop();
      this.photoChanged.set(true);
    } catch {
      this.photoError.set(true);
    } finally {
      URL.revokeObjectURL(url);
      this.preparingPhoto.set(false);
    }
  }

  get editingPhoto(): boolean {
    return !!this.photoImage;
  }

  changeCrop(axis: 'zoom' | 'x' | 'y', value: number): void {
    this.crop.update(crop => ({ ...crop, [axis]: value }));
    this.renderCrop();
  }

  removePhoto(): void {
    this.photoImage = null;
    this.photoPreview.set('');
    this.photoChanged.set(true);
    this.photoError.set(false);
  }

  private cropCanvas(limit: number): HTMLCanvasElement {
    const image = this.photoImage!;
    const { zoom, x, y } = this.crop();
    const side = Math.min(image.naturalWidth, image.naturalHeight) / zoom;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.max(1, Math.min(limit, Math.round(side)));
    canvas.getContext('2d', { alpha: false })!.drawImage(
      image, (image.naturalWidth - side) * x / 100, (image.naturalHeight - side) * y / 100,
      side, side, 0, 0, canvas.width, canvas.height,
    );
    return canvas;
  }

  private renderCrop(): void {
    this.photoPreview.set(this.cropCanvas(160).toDataURL('image/jpeg', 0.8));
  }

  addTag(field: 'languages' | 'skills', event?: Event): void {
    event?.preventDefault();
    const input = this.tagEntries[field];
    const value = input.value.trim();
    if (!value) return;
    const control = this.form.controls[field];
    if (!this.selectedTag(field, value)) {
      control.setValue([...control.value, value]);
      control.markAsDirty();
    }
    input.reset();
  }

  removeTag(field: 'languages' | 'skills', tag: string): void {
    const control = this.form.controls[field];
    control.setValue(control.value.filter(item => item !== tag));
    control.markAsDirty();
  }

  save(): void {
    if (this.saving() || this.preparingPhoto()) return;
    for (const field of this.tagFields) this.addTag(field);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.focusFirstInvalid();
      return;
    }
    if (this.submitKey && this.profile && !this.hasUnsavedChanges()
        && (!this.directoryLocked() || !this.profile.is_listed)) {
      this.saved.emit(this.profile);
      return;
    }
    const v = this.form.getRawValue();

    const province = v.province.trim();
    const district = v.district.trim();
    const locationParts = [district, province].filter(Boolean);
    const location = locationParts.join(', ');

    const payload: ActorProfilePayload = {
      stage_name: v.stage_name.trim(),
      bio: v.bio,
      gender: v.gender,
      location,
      province,
      district,
      languages: v.languages,
      skills: v.skills,
      date_of_birth: v.date_of_birth,
    };
    if (this.directoryLocked()) {
      payload.is_listed = false;
    } else if (this.showDirectorySetting && this.form.controls.is_listed.dirty) {
      payload.is_listed = v.is_listed;
    }

    this.saving.set(true);
    this.error.set(null);
    this.fieldErrors.set({});
    if (this.photoChanged() && !this.photoImage) {
      payload.remove_photo = true;
      if (this.profile?.avatar_url) payload.avatar_url = '';
    }
    if (this.photoImage) {
      this.uploadProgress.set(0);
      this.cropCanvas(800).toBlob(photo => {
        if (this.destroyed) return;
        if (!photo) {
          this.failSave(new HttpErrorResponse({ status: 0 }));
          return;
        }
        this.marketplace.saveProfilePhoto(payload, photo).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: event => {
            if (event.type === HttpEventType.UploadProgress && event.total) {
              this.uploadProgress.set(Math.round(event.loaded / event.total * 100));
            } else if (event.type === HttpEventType.Response && event.body) {
              this.completeSave(event.body);
            }
          },
          error: error => this.failSave(error),
        });
      }, 'image/jpeg', 0.84);
      return;
    }
    this.marketplace.saveProfile(payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: profile => this.completeSave(profile),
      error: error => this.failSave(error),
    });
  }

  private completeSave(profile: ActorProfile): void {
    this.saving.set(false);
    this.uploadProgress.set(null);
    this.photoChanged.set(false);
    this.photoImage = null;
    this.photoPreview.set(profile.photo_url || profile.avatar_url || '');
    this.form.markAsPristine();
    this.toast.success('marketplace.profile.saved');
    this.saved.emit(profile);
  }

  private failSave(err: HttpErrorResponse): void {
    this.saving.set(false);
    this.uploadProgress.set(null);
    const body = err.error;
    if (err.status === 400 && body && typeof body === 'object' && !('error' in body)) {
      const map: Record<string, string> = {};
      for (const [key, messages] of Object.entries(body as Record<string, unknown>)) {
        map[key] = Array.isArray(messages) ? String(messages[0]) : String(messages);
      }
      this.fieldErrors.set(map);
      this.focusFirstInvalid();
      this.toast.error('marketplace.errors.saveFailed');
    } else {
      const message = marketplaceErrorMessage(err) ?? 'marketplace.errors.saveFailed';
      this.error.set(message);
      this.toast.error(message);
    }
  }

  invalid(name: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[name];
    return c.invalid && c.touched;
  }

  hasUnsavedChanges(): boolean {
    return this.saving() || this.preparingPhoto() || this.photoChanged() || this.form.dirty
      || this.tagFields.some(field => !!this.tagEntries[field].value.trim());
  }

  private focusFirstInvalid(): void {
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  }
}
