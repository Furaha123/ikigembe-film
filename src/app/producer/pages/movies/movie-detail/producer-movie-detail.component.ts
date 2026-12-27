import {
  Component, inject, signal, computed,
  OnInit, OnDestroy, PLATFORM_ID,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FilmResubmitPayload, ProducerMovieDetail, ProducerService } from '../../../services/producer.service';
import { MultipartUploadService, UploadAbortedError } from '../../../../shared/services/multipart-upload.service';
import { ToastService } from '../../../../shared/services/toast.service';
import { apiErrorMessage, UiError } from '../../../../shared/utils/api-error';
import { staleResubmitKey, uploadErrorMessage } from '../../../../shared/utils/upload-error';
import {
  ALLOWED_DOCUMENT_EXTENSIONS, ALLOWED_VIDEO_EXTENSIONS, DOCUMENT_ACCEPT, VIDEO_ACCEPT, extensionList, hasAllowedExtension,
} from '../../../../shared/models/upload.constants';
import { VideoPlayerComponent } from '../../../../shared/components/video-player/video-player.component';
import { ModalBackdropDirective } from '../../../../shared/directives/modal-backdrop.directive';
import { FilmStatusBadgeComponent } from '../../../../shared/components/film-status-badge/film-status-badge.component';
import { lifecycleFromApproval } from '../../../../shared/utils/film-status';
import { MovieAnalyticsComponent } from './movie-analytics.component';
import { MovieDetailsPanelComponent } from './movie-details-panel.component';

type Tab = 'details' | 'analytics';

@Component({
  selector: 'app-producer-movie-detail',
  standalone: true,
  imports: [ModalBackdropDirective, TranslatePipe, CommonModule, VideoPlayerComponent, FilmStatusBadgeComponent, MovieAnalyticsComponent, MovieDetailsPanelComponent],
  templateUrl: './producer-movie-detail.component.html',
  styleUrls: ['./producer-movie-detail.component.scss', './producer-movie-detail.overlays.scss'],
})
export class ProducerMovieDetailComponent implements OnInit, OnDestroy {
  private readonly route           = inject(ActivatedRoute);
  private readonly router          = inject(Router);
  private readonly producerService = inject(ProducerService);
  private readonly uploader        = inject(MultipartUploadService);
  private readonly platformId      = inject(PLATFORM_ID);
  private readonly translate       = inject(TranslateService);
  private readonly toast           = inject(ToastService);

  movie          = signal<ProducerMovieDetail | null>(null);
  isLoading      = signal(true);
  hasError       = signal(false);
  activeTab      = signal<Tab>('analytics');
  isShareOpen    = signal(false);
  copiedFlash    = signal(false);
  isWatching     = signal(false);
  watchSrc       = signal('');
  watchLoading   = signal(false);
  watchError     = signal<string | null>(null); // translation key

  // ── Resubmit flow ─────────────────────────────────────
  resubmitOpen             = signal(false);
  resubmitVideoFile        = signal<File | null>(null);
  resubmitVideoKey         = signal<string | null>(null);
  resubmitVideoProgress    = signal(0);
  resubmitVideoUploading   = signal(false);
  resubmitVideoError       = signal<string | null>(null); // translation key

  resubmitCopyrightFile        = signal<File | null>(null);
  resubmitCopyrightKey         = signal<string | null>(null);
  resubmitCopyrightProgress    = signal(0);
  resubmitCopyrightUploading   = signal(false);
  resubmitCopyrightError       = signal<string | null>(null); // translation key

  resubmitLoading = signal(false);
  readonly videoAccept    = VIDEO_ACCEPT;
  readonly documentAccept = DOCUMENT_ACCEPT;
  resubmitError   = signal<UiError | null>(null);

  readonly isChangesRequested = computed(() => this.movie()?.approval_status === 'changes_requested');
  readonly canResubmit = computed(() => !!(this.resubmitVideoKey() || this.resubmitCopyrightKey()));
  readonly lifecycle = computed(() => {
    const movie = this.movie();
    return movie?.lifecycle_status ?? lifecycleFromApproval(movie?.approval_status, movie?.is_active);
  });

  private copiedTimer: ReturnType<typeof setTimeout> | null = null;
  private resubmitUploads: Record<'video' | 'copyright', AbortController | null> = { video: null, copyright: null };

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (!id) { this.router.navigate(['/producer/movies']); return; }
    this.producerService.getMovieDetail(id).subscribe({
      next: (data) => {
        this.movie.set(data);
        this.isLoading.set(false);
      },
      error: () => { this.isLoading.set(false); this.hasError.set(true); },
    });
  }

  back(): void { this.router.navigate(['/producer/movies']); }

  watchMovie(): void {
    const m = this.movie();
    if (!m || this.watchLoading()) return;
    // hls_url / video_url are expiring credentials — fetch fresh ones for every preview.
    this.watchLoading.set(true);
    this.watchError.set(null);
    this.producerService.getMovieDetail(m.id).subscribe({
      next: (fresh) => {
        this.watchLoading.set(false);
        const src = fresh.hls_url ?? fresh.video_url ?? '';
        if (!src) { this.watchError.set('movieDetail.watchUnavailable'); return; }
        this.watchSrc.set(src);
        this.isWatching.set(true);
      },
      error: () => {
        this.watchLoading.set(false);
        this.watchError.set('movieDetail.watchFailed');
      },
    });
  }

  closePlayer(): void {
    this.isWatching.set(false);
    this.watchSrc.set('');
  }

  openShare()  { this.isShareOpen.set(true); }
  closeShare() { this.isShareOpen.set(false); this.copiedFlash.set(false); }

  previewUrl(): string {
    const id = this.movie()?.id;
    if (!id || !isPlatformBrowser(this.platformId)) return '';
    return `${window.location.origin}/preview/${id}`;
  }

  async copyTrailerLink(): Promise<void> {
    const url = this.previewUrl();
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      this.toast.error('share.copyFailed');
      return;
    }
    this.copiedFlash.set(true);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => this.copiedFlash.set(false), 2500);
  }

  shareOnWhatsApp(): void {
    const url   = this.previewUrl();
    const title = this.movie()?.title ?? this.translate.instant('producerUi.movieDetail.thisMovie');
    if (!url) return;
    const text = encodeURIComponent(this.translate.instant('producerUi.movieDetail.whatsappText', { title, url }));
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  }

  onResubmitVideoSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.resubmitVideoFile.set(file);
    this.resubmitVideoKey.set(null);
    this.resubmitVideoError.set(null);
    this.resubmitVideoProgress.set(0);
    if (!hasAllowedExtension(file.name, ALLOWED_VIDEO_EXTENSIONS)) {
      // Fail fast: `accept` is only a hint and the backend would reject it anyway.
      this.resubmitVideoError.set(this.translate.instant('uploadErrors.videoType', { types: extensionList(ALLOWED_VIDEO_EXTENSIONS) }));
      return;
    }
    this.uploadResubmitFile(file, 'video');
  }

  onResubmitCopyrightSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.resubmitCopyrightFile.set(file);
    this.resubmitCopyrightKey.set(null);
    this.resubmitCopyrightError.set(null);
    this.resubmitCopyrightProgress.set(0);
    if (!hasAllowedExtension(file.name, ALLOWED_DOCUMENT_EXTENSIONS)) {
      this.resubmitCopyrightError.set(this.translate.instant('uploadErrors.documentType', { types: extensionList(ALLOWED_DOCUMENT_EXTENSIONS) }));
      return;
    }
    this.uploadResubmitFile(file, 'copyright');
  }

  private uploadResubmitFile(file: File, type: 'video' | 'copyright'): void {
    const setUploading = type === 'video' ? this.resubmitVideoUploading : this.resubmitCopyrightUploading;
    const setKey       = type === 'video' ? this.resubmitVideoKey       : this.resubmitCopyrightKey;
    const setProgress  = type === 'video' ? this.resubmitVideoProgress  : this.resubmitCopyrightProgress;
    const setError     = type === 'video' ? this.resubmitVideoError     : this.resubmitCopyrightError;

    this.resubmitUploads[type]?.abort();
    const controller = new AbortController();
    this.resubmitUploads[type] = controller;

    setUploading.set(true);
    // field_name routes the file to the right (private) folder; the backend rejects
    // copyright keys that weren't uploaded with field_name=copyright_document.
    const api = this.producerService.movieUploadApi(type === 'video' ? 'video_file' : 'copyright_document');
    this.uploader.upload(file, api, {
      signal: controller.signal,
      onProgress: pct => setProgress.set(pct),
    }).then(key => {
      if (this.resubmitUploads[type] !== controller) return;
      setKey.set(key);
      setProgress.set(100);
    }).catch(err => {
      if (this.resubmitUploads[type] !== controller || err instanceof UploadAbortedError) return;
      const error = uploadErrorMessage(err, 'movieDetail.resubmit.uploadFailed');
      setError.set(error);
      if (type === 'video' && error) this.toast.error(error);
    }).finally(() => {
      if (this.resubmitUploads[type] === controller) {
        this.resubmitUploads[type] = null;
        setUploading.set(false);
      }
    });
  }

  /** Close the resubmit dialog, cancelling any upload still in flight. */
  closeResubmit(): void {
    this.abortResubmitUploads();
    this.resubmitOpen.set(false);
  }

  private abortResubmitUploads(): void {
    for (const type of ['video', 'copyright'] as const) {
      if (this.resubmitUploads[type]) {
        this.resubmitUploads[type]!.abort();
        this.resubmitUploads[type] = null;
        const file = type === 'video' ? this.resubmitVideoFile : this.resubmitCopyrightFile;
        const uploading = type === 'video' ? this.resubmitVideoUploading : this.resubmitCopyrightUploading;
        file.set(null);
        uploading.set(false);
      }
    }
  }

  submitResubmit(): void {
    if (!this.canResubmit() || this.resubmitLoading()) return;
    const id = this.movie()?.id;
    if (!id) return;

    this.resubmitLoading.set(true);
    this.resubmitError.set(null);

    const payload: FilmResubmitPayload = {};
    const vk = this.resubmitVideoKey();
    const ck = this.resubmitCopyrightKey();
    if (vk) payload.video_key = vk;
    if (ck) payload.copyright_document_key = ck;

    this.producerService.resubmitFilmFiles(id, payload).subscribe({
      next: (updated) => {
        this.movie.set(updated);
        this.resubmitLoading.set(false);
        this.toast.success('producerUi.movieDetail.resubmitSuccess');
        this.resubmitOpen.set(false);
      },
      error: (err) => {
        this.resubmitLoading.set(false);
        const stale = staleResubmitKey(err);
        if (stale) {
          // The stored key can't be used again: drop it so the user uploads the file afresh.
          const [key, file] = stale === 'video'
            ? [this.resubmitVideoKey, this.resubmitVideoFile]
            : [this.resubmitCopyrightKey, this.resubmitCopyrightFile];
          key.set(null);
          file.set(null);
          this.resubmitError.set({ text: null, key: 'uploadErrors.reuploadThenResubmit' });
          return;
        }
        // 400s carry a specific, actionable reason (wrong folder, unsupported extension, …).
        this.resubmitError.set({ text: apiErrorMessage(err), key: 'movieDetail.resubmit.failed' });
      },
    });
  }

  ngOnDestroy(): void {
    this.abortResubmitUploads();
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
  }
}
