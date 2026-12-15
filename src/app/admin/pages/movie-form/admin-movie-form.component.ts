import { ToastService } from '../../../shared/services/toast.service';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AdminService, ProducerOption } from '../../services/admin.service';
import { MovieService } from '../../../shared/services/movie.service';
import { MovieUploadService } from '../../../shared/services/movie-upload.service';
import { MultipartUploadService, UploadAbortedError } from '../../../shared/services/multipart-upload.service';
import { ALLOWED_VIDEO_EXTENSIONS, extensionList, hasAllowedExtension, VIDEO_ACCEPT } from '../../../shared/models/upload.constants';
import { uploadErrorMessage } from '../../../shared/utils/upload-error';
import { MovieDetailResponse, ProductionTerms } from '../../../shared/models/movie-api.interface';
import { apiErrorMessage } from '../../../shared/utils/api-error';

type ImageField = 'thumbnail' | 'backdrop';
type VideoField = 'video' | 'trailer';

/** State of a large file going through the multipart flow before the form is saved. */
export interface VideoUpload {
  file: File | null;
  key: string | null;
  pct: number;
  uploading: boolean;
  error: string | null; // translation key
}

const EMPTY_UPLOAD: VideoUpload = { file: null, key: null, pct: 0, uploading: false, error: null };

/** Explicit split dates are Kigali wall time. Blank means "effective immediately". */
const futureKigaliDateTime: ValidatorFn = (control: AbstractControl<string>): ValidationErrors | null => {
  if (!control.value) return null;
  const [date, time] = control.value.split('T');
  const selected = Date.parse(kigaliDateTimeToIso(date, time));
  return Number.isFinite(selected) && selected < Date.now() ? { pastDate: true } : null;
};

/** Detail response fields the edit form reads that IVideoContent doesn't declare. */
type EditableMovie = MovieDetailResponse & {
  cast?: string[] | string | null;
  genres?: string[] | string | null;
  producer?: string | null;
  is_active?: boolean;
};

/**
 * Admin create/edit film. Videos use the same multipart flow as producer uploads:
 * the video/trailer is uploaded to storage first and sent as `video_key` /
 * `trailer_key` — `/movies/create/` and `/movies/<id>/update/` ignore raw
 * `video_file` / `trailer_file` uploads. Images are sent as files.
 */
import { isoToKigaliParts, kigaliDateTimeToIso } from '../../../shared/utils/local-date';
@Component({
  selector: 'app-admin-movie-form',
  imports: [CommonModule, ReactiveFormsModule, TranslatePipe],
  templateUrl: './admin-movie-form.component.html',
  styleUrl: './admin-movie-form.component.scss'
})
export class AdminMovieFormComponent implements OnInit, OnDestroy {
  private readonly toast = inject(ToastService);
  private readonly adminService  = inject(AdminService);
  private readonly movieService  = inject(MovieService);
  private readonly movieUpload   = inject(MovieUploadService);
  private readonly uploader      = inject(MultipartUploadService);
  private readonly fb            = inject(FormBuilder);
  private readonly router        = inject(Router);
  private readonly route         = inject(ActivatedRoute);
  private readonly translate     = inject(TranslateService);

  readonly videoAccept = VIDEO_ACCEPT;
  readonly languages = ['rw', 'en', 'fr', 'sw'];

  // ── Mode ──────────────────────────────────────────────────────────────
  editId     = signal<number | null>(null);
  isEditMode = signal(false);
  isLoadingMovie = signal(false);

  // ── Data ──────────────────────────────────────────────────────────────
  producers  = signal<ProducerOption[]>([]);
  producersLoading = signal(false);
  producersLoadFailed = signal(false);
  isSaving   = signal(false);
  saveError  = signal<string | null>(null);
  defaultFilmPrice = signal<number | null>(null);
  priceLoadFailed = signal(false);
  productionTerms = signal<ProductionTerms | null>(null);
  arrangement = signal('producer_produced');
  readonly minimumArrangementDateTime = (() => {
    const nextMinute = new Date(Date.now() + 60_000);
    const { date, time } = isoToKigaliParts(nextMinute.toISOString());
    return `${date}T${time}`;
  })();
  readonly selectedPercentages = computed(() => this.arrangement() === 'preserve'
    ? { producer: this.productionTerms()?.producer_percentage ?? 70, platform: this.productionTerms()?.platform_percentage ?? 30 }
    : this.arrangement() === 'ikigembe_produced' ? { producer: 30, platform: 70 } : { producer: 70, platform: 30 });
  selectArrangement(value: string) {
    this.arrangement.set(value);
    this.form.controls.production_arrangement.setValue(value);
    this.form.controls.replace_custom_agreement.setValue(false);
  }

  // ── File state ────────────────────────────────────────────────────────
  thumbnailFile = signal<File | null>(null);
  backdropFile  = signal<File | null>(null);
  video         = signal<VideoUpload>({ ...EMPTY_UPLOAD });
  trailer       = signal<VideoUpload>({ ...EMPTY_UPLOAD });

  /** Translation keys for missing required files. */
  filesError = signal<{ thumbnail?: string; video?: string; backdrop?: string }>({});

  // ── Genres (admin-managed vocabulary from the API) ───────────────────
  genreOptions  = signal<string[]>([]);
  genresError   = signal(false);
  selectedGenres = signal<string[]>([]);
  /** The film's genres that are no longer active: kept unless unticked, never offered to others. */
  private readonly filmGenres = signal<string[]>([]);
  readonly genreChoices = computed(() => {
    const active = this.genreOptions();
    const kept = this.filmGenres().filter(g => !active.some(a => a.toLowerCase() === g.toLowerCase()));
    return [...active.map(name => ({ name, inactive: false })), ...kept.map(name => ({ name, inactive: true }))];
  });

  uploading = computed(() => this.video().uploading || this.trailer().uploading);

  private readonly controllers: Partial<Record<VideoField, AbortController>> = {};

  form = this.fb.group({
    title:        ['', Validators.required],
    overview:     ['', Validators.required],
    release_date: ['', Validators.required],
    release_time: ['00:00'],   // Kigali time; the film is purchasable/streamable from this moment
    price:        this.fb.control<number | null>(null, [Validators.required, Validators.min(1)]),
    cast:         [''],
    director:     [''],
    writer:       [''],
    original_language: [''],
    production_arrangement: ['producer_produced'],
    arrangement_effective_from: ['', futureKigaliDateTime],
    replace_custom_agreement: [false],
    producer:     [''],   // producer account id (sent as producer_profile)
    is_active:    [true],
  });

  ngOnInit() {
    this.loadGenreOptions();
    this.loadProducerOptions();

    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.editId.set(+id);
      this.isEditMode.set(true);
      this.selectArrangement('preserve');
      this.loadMovieForEdit(+id);
    }
    this.loadDefaultFilmPrice();
  }

  loadProducerOptions() {
    if (this.producersLoading()) return;
    this.producersLoading.set(true);
    this.producersLoadFailed.set(false);
    this.adminService.getProducerOptions().subscribe({
      next: data => { this.producers.set(data); this.producersLoading.set(false); },
      error: () => { this.producersLoading.set(false); this.producersLoadFailed.set(true); },
    });
  }

  loadDefaultFilmPrice() {
    this.priceLoadFailed.set(false);
    this.adminService.getDefaultFilmPrice().subscribe({
      next: price => {
        this.defaultFilmPrice.set(price);
        const control = this.form.controls.price;
        if (!this.isEditMode() && control.pristine && control.value === null) control.setValue(price);
      },
      error: () => this.priceLoadFailed.set(true),
    });
  }

  ngOnDestroy(): void {
    // Leaving the page cancels unfinished uploads (and aborts them server-side).
    Object.values(this.controllers).forEach(c => c?.abort());
  }

  private loadMovieForEdit(id: number) {
    this.isLoadingMovie.set(true);
    this.movieService.getMovieDetails(id).subscribe({
      next: (res) => {
        const movie = res as EditableMovie;
        this.productionTerms.set(movie.production_terms ?? null);
        const list = (v: string[] | string | null | undefined) => Array.isArray(v) ? v.join(', ') : (v ?? '');
        this.form.patchValue({
          title:        movie.title ?? '',
          overview:     movie.overview ?? '',
          ...(movie.release_at
            ? { release_date: isoToKigaliParts(movie.release_at).date, release_time: isoToKigaliParts(movie.release_at).time }
            : { release_date: movie.release_date ?? '', release_time: '00:00' }),
          price:        movie.price ?? null,
          cast:         list(movie.cast),
          director:     movie.director ?? '',
          writer:       movie.writer ?? '',
          original_language: movie.original_language ?? '',
          producer:     movie.producer_profile?.id ? String(movie.producer_profile.id) : '',
          is_active:    movie.is_active ?? true,
        });
        const genres = Array.isArray(movie.genres)
          ? movie.genres
          : (movie.genres ?? '').split(',').map(g => g.trim()).filter(Boolean);
        this.filmGenres.set(genres);
        this.selectedGenres.set(genres);
        this.isLoadingMovie.set(false);
      },
      error: () => this.isLoadingMovie.set(false),
    });
  }

  loadGenreOptions() {
    this.genresError.set(false);
    this.movieService.getGenreOptions().subscribe({
      next: names => this.genreOptions.set(names),
      error: () => this.genresError.set(true),
    });
  }

  isGenreSelected(name: string): boolean {
    return this.selectedGenres().includes(name);
  }

  toggleGenre(name: string) {
    this.selectedGenres.update(list => list.includes(name) ? list.filter(g => g !== name) : [...list, name]);
  }

  // ── Images (sent as files) ──────────────────────────────────────────────
  onImageChange(event: Event, field: ImageField) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (file && !file.type.startsWith('image/')) {
      this.filesError.update(e => ({ ...e, [field]: 'admin.movieForm.errors.imageType' }));
      return;
    }
    (field === 'thumbnail' ? this.thumbnailFile : this.backdropFile).set(file);
    this.filesError.update(e => ({ ...e, [field]: undefined }));
  }

  removeImage(field: ImageField) {
    (field === 'thumbnail' ? this.thumbnailFile : this.backdropFile).set(null);
  }

  // ── Videos (multipart upload, started on selection) ─────────────────────
  onVideoChange(event: Event, field: VideoField) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;
    if (!hasAllowedExtension(file.name, ALLOWED_VIDEO_EXTENSIONS)) {
      this.state(field).set({ ...EMPTY_UPLOAD, error: this.translate.instant('uploadErrors.videoType', { types: extensionList(ALLOWED_VIDEO_EXTENSIONS) }) });
      return;
    }
    if (field === 'video') this.filesError.update(e => ({ ...e, video: undefined }));
    this.startUpload(field, file);
  }

  retryUpload(field: VideoField) {
    const file = this.state(field)().file;
    if (file) this.startUpload(field, file);
  }

  removeVideo(field: VideoField) {
    this.controllers[field]?.abort();
    delete this.controllers[field];
    this.state(field).set({ ...EMPTY_UPLOAD });
  }

  private startUpload(field: VideoField, file: File) {
    this.controllers[field]?.abort();
    const controller = new AbortController();
    this.controllers[field] = controller;
    const s = this.state(field);
    s.set({ file, key: null, pct: 0, uploading: true, error: null });

    this.uploader.upload(file, this.movieUpload.api(field === 'video' ? 'video_file' : 'trailer_file'), {
      signal: controller.signal,
      onProgress: pct => s.update(v => ({ ...v, pct })),
    }).then(key => {
      if (this.controllers[field] !== controller) return;
      s.set({ file, key, pct: 100, uploading: false, error: null });
      this.toast.success('feedback.videoUploaded');
    }).catch((err: unknown) => {
      if (this.controllers[field] !== controller || err instanceof UploadAbortedError) return;
      const error = uploadErrorMessage(err, 'admin.movieForm.errors.uploadFailed');
      s.set({ file, key: null, pct: 0, uploading: false, error });
      if (field === 'video' && error) this.toast.error(error);
    }).finally(() => {
      if (this.controllers[field] === controller) delete this.controllers[field];
    });
  }

  private state(field: VideoField) {
    return field === 'video' ? this.video : this.trailer;
  }

  // ── Submit ─────────────────────────────────────────────────────────────
  /** `asDraft` (create only): saved as a draft — not live, the video may come later. */
  save(asDraft = false) {
    if (this.isLoadingMovie()) return;
    if (this.arrangement() !== 'preserve' && !this.form.controls.producer.value) {
      this.saveError.set('productionArrangement.producerRequired'); return;
    }
    if (this.arrangement() !== 'preserve' && this.productionTerms()?.arrangement === 'custom' && !this.form.controls.replace_custom_agreement.value) {
      this.saveError.set('productionArrangement.confirmRequired'); return;
    }
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    if (this.uploading()) { this.saveError.set('admin.movieForm.errors.waitForUpload'); return; }

    if (!this.isEditMode()) {
      const errors: { thumbnail?: string; video?: string } = {};
      if (!this.thumbnailFile()) errors.thumbnail = 'admin.movieForm.errors.thumbnailRequired';
      if (!this.video().key && !asDraft) errors.video = 'admin.movieForm.errors.videoRequired';
      if (Object.keys(errors).length) { this.filesError.set(errors); return; }
    }

    this.isSaving.set(true);
    this.saveError.set(null);

    const fd = this.buildFormData();
    if (asDraft && !this.isEditMode()) fd.append('save_as_draft', 'true');
    const request$ = this.isEditMode()
      ? this.adminService.updateMovie(this.editId()!, fd)
      : this.adminService.createMovie(fd);

    request$.subscribe({
      next: () => {
        this.isSaving.set(false);
        this.toast.success('feedback.filmSaved');
        this.router.navigate(['/admin/movies']);
      },
      error: (err: HttpErrorResponse) => {
        this.isSaving.set(false);
        const body = err.error;
        if (body && typeof body === 'object' && 'arrangement_effective_from' in body) {
          const control = this.form.controls.arrangement_effective_from;
          control.setErrors({ ...control.errors, pastDate: true });
          control.markAsTouched();
          this.saveError.set(null);
          return;
        }
        this.saveError.set(apiErrorMessage(err) ?? firstFieldError(err) ?? 'admin.movieForm.errors.saveFailed');
      },
    });
  }

  /** multipart/form-data for /movies/create/ and /movies/<id>/update/. */
  buildFormData(): FormData {
    const v = this.form.value;
    const fd = new FormData();

    if (this.arrangement() !== 'preserve') {
      fd.append('production_arrangement', this.arrangement());
      fd.append('replace_custom_agreement', String(v.replace_custom_agreement ?? false));
      if (this.productionTerms()?.share_id != null) fd.append('expected_revenue_share_id', String(this.productionTerms()!.share_id));
      if (v.arrangement_effective_from) {
        const [date, time] = v.arrangement_effective_from.split('T');
        fd.append('arrangement_effective_from', kigaliDateTimeToIso(date, time));
      }
    }
    fd.append('title',        v.title ?? '');
    fd.append('overview',     v.overview ?? '');
    fd.append('release_date', v.release_date ?? '');
    if (v.release_date) fd.append('release_at', kigaliDateTimeToIso(v.release_date, v.release_time));
    if (v.price != null) fd.append('price', String(v.price));
    fd.append('is_active',    String(v.is_active ?? true));

    const list = (s: string | null | undefined) => JSON.stringify((s ?? '').split(',').map(x => x.trim()).filter(Boolean));
    if (v.cast?.trim())   fd.append('cast',   list(v.cast));
    fd.append('director', v.director?.trim() ?? '');
    fd.append('writer', v.writer?.trim() ?? '');
    fd.append('original_language', v.original_language ?? '');
    fd.append('genres', JSON.stringify(this.selectedGenres()));

    // Link the film to the producer's account (earnings, dashboard) and keep the display name.
    const producer = this.producers().find(p => String(p.id) === String(v.producer ?? ''));
    if (producer) {
      fd.append('producer_profile', String(producer.id));
      fd.append('producer', producer.studio_name || producer.name);
    }

    if (this.thumbnailFile()) fd.append('thumbnail', this.thumbnailFile()!);
    if (this.backdropFile())  fd.append('backdrop',  this.backdropFile()!);
    if (this.video().key)     fd.append('video_key',   this.video().key!);
    if (this.trailer().key)   fd.append('trailer_key', this.trailer().key!);

    return fd;
  }

  cancel() {
    this.router.navigate(['/admin/movies']);
  }

  formatBytes(bytes: number): string {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  }
}

/** "field: message" from a DRF `{ field: [msg] }` validation error. */
function firstFieldError(err: HttpErrorResponse): string | null {
  const body: unknown = err.error;
  if (!body || typeof body !== 'object') return null;
  const [field, msgs] = Object.entries(body as Record<string, unknown>)[0] ?? [];
  if (!field) return null;
  const msg = Array.isArray(msgs) ? String(msgs[0]) : String(msgs);
  return `${field}: ${msg}`;
}
