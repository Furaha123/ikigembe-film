import { ToastService } from '../../../shared/services/toast.service';
import { Component, inject, signal, computed } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ProducerService } from '../../services/producer.service';
import { MultipartUploadService } from '../../../shared/services/multipart-upload.service';
import { ALLOWED_DOCUMENT_EXTENSIONS, ALLOWED_VIDEO_EXTENSIONS, DOCUMENT_ACCEPT, extensionList, hasAllowedExtension, VIDEO_ACCEPT } from '../../../shared/models/upload.constants';
import { uploadErrorMessage } from '../../../shared/utils/upload-error';
import { DatePickerComponent } from '../../../shared/components/date-picker/date-picker';
import { toLocalDateString } from '../../../shared/utils/local-date';
import { FormValidationFeedback } from '../../../shared/services/form-validation-feedback.service';

type WizardStep = 'rules' | 'details' | 'trailer' | 'movie' | 'copyright' | 'review';

const STEP_FIELDS = {
  details: {
    title: 'upload.details.movieTitle',
    logline: 'upload.details.logline',
    synopsis: 'upload.details.synopsis',
    copyright_notice: 'producerUi.copyrightNotice.label',
    release_date: 'upload.details.releaseDate',
    director: 'upload.details.director',
    writer: 'upload.details.writer',
    cast: 'upload.details.cast',
    genres: 'upload.details.genres',
    thumbnail: 'upload.details.thumbnail',
    backdrop: 'producerUi.upload.backdropLabel',
  },
  trailer: { trailer_key: 'upload.steps.trailer' },
  movie: { video_key: 'upload.steps.movie' },
  copyright: { copyright_document: 'upload.steps.copyright' },
  review: { terms: 'formValidation.termsLabel' },
};

type ValidationStep = keyof typeof STEP_FIELDS;
type UploadField = { [Step in ValidationStep]: keyof typeof STEP_FIELDS[Step] }[ValidationStep];
const VALIDATION_STEPS = Object.keys(STEP_FIELDS) as ValidationStep[];
const FIELD_ALIASES: Readonly<Record<string, UploadField>> = {
  overview: 'synopsis',
  trailer_file: 'trailer_key',
  video_file: 'video_key',
  copyright_document_key: 'copyright_document',
};

function fieldMessages(value: unknown): string[] {
  if (typeof value === 'string') return value.trim() ? [value] : [];
  return Array.isArray(value) ? value.flatMap(fieldMessages) : [];
}

const UPLOAD_RULES = [
  'producerUi.upload.rules.duration',
  'producerUi.upload.rules.size',
  'producerUi.upload.rules.quality',
  'producerUi.upload.rules.sound',
  'producerUi.upload.rules.subtitles',
  'producerUi.upload.rules.original',
];

const ALL_GENRES = [
  'Action', 'Adventure', 'Animation', 'Comedy', 'Crime',
  'Documentary', 'Drama', 'Fantasy', 'Horror', 'Musical',
  'Mystery', 'Romance', 'Sci-Fi', 'Thriller', 'Western',
];

@Component({
  selector: 'app-producer-upload',
  imports: [TranslatePipe, CommonModule, ReactiveFormsModule, DatePickerComponent],
  providers: [FormValidationFeedback],
  templateUrl: './producer-upload.component.html',
  styleUrl: './producer-upload.component.scss',
})
export class ProducerUploadComponent {
  private readonly toast = inject(ToastService);
  private readonly fb              = inject(FormBuilder);
  private readonly producerService = inject(ProducerService);
  private readonly uploader        = inject(MultipartUploadService);
  private readonly router          = inject(Router);
  private readonly translate       = inject(TranslateService);
  private readonly feedback        = inject(FormValidationFeedback);
  private readonly attemptedSteps  = signal(new Set<ValidationStep>());
  private readonly serverErrors    = signal<Partial<Record<UploadField, string>>>({});

  readonly RULES      = UPLOAD_RULES;
  readonly ALL_GENRES = ALL_GENRES;

  currentStep   = signal<WizardStep>('rules');
  submitSuccess = signal(false);

  // ── Details form ─────────────────────────────────────
  detailsForm = this.fb.group({
    copyright_notice: ['', Validators.maxLength(120)],
    title:        ['', [Validators.required, Validators.minLength(2)]],
    logline:     ['', [Validators.required, Validators.minLength(10), Validators.maxLength(200)]],
    synopsis:     ['', [Validators.required, Validators.minLength(20), Validators.maxLength(600)]],
    release_date: ['', Validators.required],
    cast:         [''],
    director:     [''],
    writer:       [''],
  });

  // ── Genre selection ───────────────────────────────────
  selectedGenres = signal<Set<string>>(new Set());

  toggleGenre(genre: string) {
    this.clearServerError('genres');
    this.selectedGenres.update(set => {
      const next = new Set(set);
      if (next.has(genre)) next.delete(genre);
      else next.add(genre);
      return next;
    });
  }

  isGenreSelected(genre: string) { return this.selectedGenres().has(genre); }
  genresDisplay = computed(() => Array.from(this.selectedGenres()).join(', '));

  // ── Thumbnail ─────────────────────────────────────────
  thumbnailFile    = signal<File | null>(null);
  thumbnailPreview = signal<string | null>(null);
  thumbnailError   = signal<string | null>(null);

  // ── Backdrop ──────────────────────────────────────────
  backdropFile    = signal<File | null>(null);
  backdropPreview = signal<string | null>(null);
  backdropError   = signal<string | null>(null);

  // ── Trailer ───────────────────────────────────────────
  trailerFile        = signal<File | null>(null);
  trailerKey         = signal<string | null>(null);
  trailerUploadPct   = signal(0);
  isUploadingTrailer = signal(false);
  trailerUploadError = signal<string | null>(null);
  isDraggingTrailer  = signal(false);

  // ── Full Movie ────────────────────────────────────────
  movieFile        = signal<File | null>(null);
  movieKey         = signal<string | null>(null);
  movieUploadPct   = signal(0);
  isUploadingMovie = signal(false);
  movieUploadError = signal<string | null>(null);
  movieErrors      = signal<string[]>([]);
  isDraggingMovie  = signal(false);

  // ── Copyright Document ────────────────────────────────
  copyrightFile  = signal<File | null>(null);
  copyrightError = signal<string | null>(null);

  // ── Submit ────────────────────────────────────────────
  isSubmitting  = signal(false);
  submitError   = signal<string | null>(null);
  termsAccepted = signal(false);

  // ── Computed ──────────────────────────────────────────
  stepIndex = computed(() => {
    const map: Record<WizardStep, number> = { rules: -1, details: 0, trailer: 1, movie: 2, copyright: 3, review: 4 };
    return map[this.currentStep()];
  });

  get title()       { return this.detailsForm.get('title'); }
  get logline()    { return this.detailsForm.get('logline'); }
  get synopsis()    { return this.detailsForm.get('synopsis'); }
  get releaseDate() { return this.detailsForm.get('release_date'); }
  get cast()        { return this.detailsForm.get('cast'); }
  get director()    { return this.detailsForm.get('director'); }
  get writer()      { return this.detailsForm.get('writer'); }

  constructor() {
    for (const [key, control] of Object.entries(this.detailsForm.controls)) {
      control.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.clearServerError(key as UploadField));
    }
  }

  onReleaseDateChange(date: Date): void {
    const iso = toLocalDateString(date); // YYYY-MM-DD
    this.detailsForm.get('release_date')!.setValue(iso);
    this.detailsForm.get('release_date')!.markAsTouched();
  }

  // ── Navigation ────────────────────────────────────────
  startUpload() { this.currentStep.set('details'); }

  nextFromDetails() {
    if (this.validate(['details'])) this.currentStep.set('trailer');
  }

  nextFromTrailer() {
    if (this.isUploadingTrailer()) return;
    if (this.validate(['trailer'])) this.currentStep.set('movie');
  }

  nextFromMovie() {
    if (this.isUploadingMovie()) return;
    if (this.validate(['movie'])) this.currentStep.set('copyright');
  }

  nextFromCopyright() {
    if (this.validate(['copyright'])) this.currentStep.set('review');
  }

  goBack() {
    const prev: Record<WizardStep, WizardStep | null> = {
      rules: null, details: 'rules', trailer: 'details',
      movie: 'trailer', copyright: 'movie', review: 'copyright',
    };
    const p = prev[this.currentStep()];
    if (p) {
      this.feedback.cancelFocus();
      this.currentStep.set(p);
    }
  }

  private fieldsFor(step: ValidationStep) {
    return Object.entries(STEP_FIELDS[step]).map(([key, label]) => ({ key: key as UploadField, label }));
  }

  private validate(steps: readonly ValidationStep[]): boolean {
    if (steps.includes('details')) this.detailsForm.markAllAsTouched();
    this.attemptedSteps.update(previous => new Set([...previous, ...steps]));
    return !this.reportInvalid(steps);
  }

  private reportInvalid(steps: readonly ValidationStep[]): boolean {
    const invalid = steps.map(step => ({
      step,
      fields: this.fieldsFor(step).filter(({ key }) => this.fieldError(key)),
    }));
    const first = invalid.find(({ fields }) => fields.length);
    if (!first) {
      this.feedback.cancelFocus();
      return false;
    }
    this.currentStep.set(first.step);
    this.feedback.report(invalid.flatMap(({ fields }) => fields), '[aria-current="step"]');
    return true;
  }

  fieldError(field: UploadField): string | null {
    const serverError = this.serverErrors()[field];
    if (serverError) return serverError;

    const control = this.detailsForm.get(field);
    if (control?.touched && control.invalid) {
      switch (field) {
        case 'title':
          return control.hasError('required') ? 'upload.details.titleRequired' : 'formValidation.titleMin';
        case 'logline':
        case 'synopsis':
          if (control.hasError('required')) return `upload.details.${field}Required`;
          return `upload.details.${field}${control.hasError('minlength') ? 'Min' : 'Max'}`;
        case 'release_date':
          return 'upload.details.releaseDateRequired';
        case 'copyright_notice':
          return 'producerUi.copyrightNotice.tooLong';
      }
    }

    switch (field) {
      case 'genres':
        return this.attemptedSteps().has('details') && !this.selectedGenres().size ? 'upload.details.genresRequired' : null;
      case 'thumbnail':
        return this.thumbnailError() ?? (this.attemptedSteps().has('details') && !this.thumbnailFile() ? 'producerUi.upload.thumbnailRequired' : null);
      case 'backdrop':
        return this.backdropError();
      case 'trailer_key':
        return this.trailerUploadError() ?? (this.trailerFile() && !this.trailerKey() && !this.isUploadingTrailer() ? 'formValidation.trailerIncomplete' : null);
      case 'video_key':
        return this.movieErrors().join(' ') || this.movieUploadError() ||
          (this.attemptedSteps().has('movie') && !this.movieKey() && !this.isUploadingMovie() ? 'formValidation.movieRequired' : null);
      case 'copyright_document':
        return this.copyrightError();
      case 'terms':
        return this.attemptedSteps().has('review') && !this.termsAccepted() ? 'formValidation.termsRequired' : null;
      default:
        return null;
    }
  }

  private clearServerError(field: UploadField): void {
    if (this.serverErrors()[field]) this.serverErrors.update(errors => ({ ...errors, [field]: undefined }));
  }

  setTerms(accepted: boolean): void {
    this.termsAccepted.set(accepted);
    this.clearServerError('terms');
  }

  // ── Thumbnail ─────────────────────────────────────────
  onThumbnailSelect(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      this.thumbnailError.set('producerUi.common.imageTypeInvalid');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.thumbnailError.set('producerUi.common.imageTooLarge');
      return;
    }
    this.thumbnailError.set(null);
    this.clearServerError('thumbnail');
    this.thumbnailFile.set(file);
    const reader = new FileReader();
    reader.onload = (e) => this.thumbnailPreview.set(e.target?.result as string);
    reader.readAsDataURL(file);
  }

  removeThumbnail() {
    this.thumbnailFile.set(null);
    this.thumbnailPreview.set(null);
    this.thumbnailError.set(null);
    this.clearServerError('thumbnail');
  }

  // ── Backdrop handlers ─────────────────────────────────
  onBackdropSelect(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      this.backdropError.set('producerUi.common.imageTypeInvalid');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.backdropError.set('producerUi.common.imageTooLarge');
      return;
    }
    this.backdropError.set(null);
    this.clearServerError('backdrop');
    this.backdropFile.set(file);
    const reader = new FileReader();
    reader.onload = (e) => this.backdropPreview.set(e.target?.result as string);
    reader.readAsDataURL(file);
  }

  removeBackdrop() {
    this.backdropFile.set(null);
    this.backdropPreview.set(null);
    this.backdropError.set(null);
    this.clearServerError('backdrop');
  }

  // ── Trailer handlers ──────────────────────────────────
  onTrailerDragOver(e: DragEvent) { e.preventDefault(); this.isDraggingTrailer.set(true); }
  onTrailerDragLeave()            { this.isDraggingTrailer.set(false); }
  onTrailerDrop(e: DragEvent) {
    e.preventDefault();
    this.isDraggingTrailer.set(false);
    const f = e.dataTransfer?.files[0];
    if (f) this.handleTrailerFile(f);
  }
  onTrailerSelect(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) this.handleTrailerFile(f);
  }

  private handleTrailerFile(file: File) {
    if (this.isUploadingTrailer()) return;
    this.trailerUploadError.set(null);
    if (!hasAllowedExtension(file.name, ALLOWED_VIDEO_EXTENSIONS)) {
      this.trailerUploadError.set(this.translate.instant('uploadErrors.videoType', { types: extensionList(ALLOWED_VIDEO_EXTENSIONS) }));
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      this.trailerUploadError.set(this.translate.instant('producerUi.common.fileTooLarge', { size: 100 }));
      return;
    }
    this.trailerFile.set(file);
    this.trailerKey.set(null);
    this.startS3Upload(file, 'trailer_file');
  }

  retryTrailer() {
    const f = this.trailerFile();
    if (f) {
      this.trailerKey.set(null);
      this.startS3Upload(f, 'trailer_file');
    }
  }

  removeTrailer() {
    if (this.isUploadingTrailer()) return;
    this.trailerFile.set(null);
    this.trailerKey.set(null);
    this.trailerUploadError.set(null);
    this.clearServerError('trailer_key');
  }

  // ── Movie handlers ────────────────────────────────────
  onMovieDragOver(e: DragEvent) { e.preventDefault(); this.isDraggingMovie.set(true); }
  onMovieDragLeave()            { this.isDraggingMovie.set(false); }
  onMovieDrop(e: DragEvent) {
    e.preventDefault();
    this.isDraggingMovie.set(false);
    const f = e.dataTransfer?.files[0];
    if (f) this.handleMovieFile(f);
  }
  onMovieSelect(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) this.handleMovieFile(f);
  }

  private handleMovieFile(file: File) {
    if (this.isUploadingMovie()) return;
    const errors: string[] = [];
    if (!hasAllowedExtension(file.name, ALLOWED_VIDEO_EXTENSIONS)) errors.push(this.translate.instant('uploadErrors.videoType', { types: extensionList(ALLOWED_VIDEO_EXTENSIONS) }));
    if (file.size > 200 * 1024 * 1024) errors.push(this.translate.instant('producerUi.common.fileTooLarge', { size: 200 }));
    if (errors.length) { this.movieErrors.set(errors); return; }
    this.movieErrors.set([]);
    this.movieFile.set(file);
    this.movieKey.set(null);
    this.startS3Upload(file, 'video_file');
  }

  retryMovie() {
    const f = this.movieFile();
    if (f) {
      this.movieKey.set(null);
      this.startS3Upload(f, 'video_file');
    }
  }

  removeMovie() {
    if (this.isUploadingMovie()) return;
    this.movieFile.set(null);
    this.movieKey.set(null);
    this.movieUploadError.set(null);
    this.movieErrors.set([]);
    this.clearServerError('video_key');
  }

  // ── Copyright handlers ────────────────────────────────
  onCopyrightSelect(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.handleCopyrightFile(file);
  }

  onCopyrightDragOver(e: DragEvent)  { e.preventDefault(); }
  onCopyrightDrop(e: DragEvent) {
    e.preventDefault();
    const f = e.dataTransfer?.files[0];
    if (f) this.handleCopyrightFile(f);
  }

  removeCopyright() {
    this.copyrightFile.set(null);
    this.copyrightError.set(null);
    this.clearServerError('copyright_document');
  }

  private handleCopyrightFile(file: File) {
    if (!hasAllowedExtension(file.name, ALLOWED_DOCUMENT_EXTENSIONS)) {
      this.copyrightError.set(this.translate.instant('uploadErrors.documentType', { types: extensionList(ALLOWED_DOCUMENT_EXTENSIONS) }));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      this.copyrightError.set('producerUi.upload.copyrightSize');
      return;
    }
    this.copyrightError.set(null);
    this.clearServerError('copyright_document');
    this.copyrightFile.set(file);
  }

  // ── S3 multipart upload ───────────────────────────────
  private startS3Upload(file: File, fieldName: 'video_file' | 'trailer_file') {
    const isTrailer = fieldName === 'trailer_file';
    this.clearServerError(isTrailer ? 'trailer_key' : 'video_key');

    if (isTrailer) {
      this.isUploadingTrailer.set(true);
      this.trailerUploadPct.set(0);
      this.trailerUploadError.set(null);
    } else {
      this.isUploadingMovie.set(true);
      this.movieUploadPct.set(0);
      this.movieUploadError.set(null);
    }

    this.uploader.upload(file, this.producerService.movieUploadApi(fieldName), {
      onProgress: pct => {
        if (isTrailer) this.trailerUploadPct.set(pct);
        else           this.movieUploadPct.set(pct);
      },
    }).then(key => {
      this.toast.success('feedback.videoUploaded');
      if (isTrailer) {
        this.trailerKey.set(key);
        this.isUploadingTrailer.set(false);
      } else {
        this.movieKey.set(key);
        this.isUploadingMovie.set(false);
      }
    }).catch(err => {
      const msg = uploadErrorMessage(err, 'producerUi.common.uploadFailed'); // null = cancelled
      if (isTrailer) {
        this.trailerUploadError.set(msg);
        this.isUploadingTrailer.set(false);
      } else {
        this.movieUploadError.set(msg);
        if (msg) this.toast.error(msg);
        this.isUploadingMovie.set(false);
      }
    });
  }

  readonly videoAccept = VIDEO_ACCEPT;
  readonly documentAccept = DOCUMENT_ACCEPT;

  // ── Submit ────────────────────────────────────────────
  private submissionUuid?: string;

  submit() {
    if (this.isSubmitting() || this.submitSuccess() || this.isUploadingMovie() || this.isUploadingTrailer()) return;
    this.submitError.set(null);
    if (!this.validate(VALIDATION_STEPS)) return;
    this.isSubmitting.set(true);

    const v = this.detailsForm.value;
    const fd = new FormData();
    this.submissionUuid ??= globalThis.crypto.randomUUID();
    fd.append('submission_uuid', this.submissionUuid);

    fd.append('title',            v.title!);
    fd.append('overview',         v.synopsis!);
    fd.append('release_date',     v.release_date!);
    fd.append('is_active', 'false');
    fd.append('video_key',        this.movieKey()!);

    if (this.trailerKey()) fd.append('trailer_key', this.trailerKey()!);

    const genres = Array.from(this.selectedGenres());
    if (genres.length) {
      fd.append('genres', JSON.stringify(genres));
    }
    if (v.cast?.trim()) {
      fd.append('cast', JSON.stringify(v.cast.split(',').map((s: string) => s.trim()).filter(Boolean)));
    }
    if (v.director?.trim()) fd.append('director', v.director.trim());
    if (v.writer?.trim())   fd.append('writer',   v.writer.trim());

    if (this.thumbnailFile()) fd.append('thumbnail', this.thumbnailFile()!);
    if (this.backdropFile())  fd.append('backdrop',  this.backdropFile()!);
    if (v.copyright_notice?.trim()) fd.append('copyright_notice', v.copyright_notice.trim());
    if (this.copyrightFile()) fd.append('copyright_document', this.copyrightFile()!);

    this.producerService.submitMovie(fd).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.submitSuccess.set(true);
      },
      error: (err) => {
        this.isSubmitting.set(false);
        if (err?.status === 400 && this.reportServerFieldErrors(err.error)) return;
        const code = err?.error?.code;
        if (code === 'invalid_full_film' || code === 'film_duration_out_of_range') {
          const message = uploadErrorMessage(err, 'producerUi.upload.submitFailed');
          if (message) {
            this.serverErrors.set({ video_key: message });
            this.reportInvalid(VALIDATION_STEPS);
          }
          return;
        }
        if (typeof code === 'string' && code.startsWith('film_')) {
          const message = uploadErrorMessage(err, 'producerUi.upload.submitFailed');
          this.submitError.set(message);
          if (message) this.toast.error(message);
          return;
        }
        const body = err?.error;
        const message = body && typeof body === 'object'
          ? fieldMessages(body.error ?? body.detail ?? body.non_field_errors)[0] ??
            Object.values(body).flatMap(fieldMessages)[0]
          : undefined;
        this.submitError.set(message ?? 'producerUi.upload.submitFailed');
        this.toast.error(this.submitError()!);
      },
    });
  }

  private reportServerFieldErrors(body: unknown): boolean {
    if (!body || typeof body !== 'object') return false;
    const response = body as Record<string, unknown>;
    const knownFields = new Set<string>(VALIDATION_STEPS.flatMap(step => this.fieldsFor(step).map(({ key }) => key)));
    const errors: Partial<Record<UploadField, string>> = {};
    for (const source of [response, response['errors'], response['field_errors']]) {
      if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
      for (const [name, value] of Object.entries(source)) {
        const key = Object.hasOwn(FIELD_ALIASES, name) ? FIELD_ALIASES[name] : name;
        const messages = fieldMessages(value);
        if (knownFields.has(key) && messages.length) errors[key as UploadField] = messages.join(' ');
      }
    }
    if (!Object.keys(errors).length) return false;
    this.serverErrors.set(errors);
    return this.reportInvalid(VALIDATION_STEPS);
  }

  goToDashboard() { this.router.navigate(['/producer/dashboard']); }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
    return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }
}
