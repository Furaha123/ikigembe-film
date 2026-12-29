import { TalentVideoPreviewComponent } from '../../../shared/components/talent-video-preview.component';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { HeaderComponent } from '../../../core/components/header/header.component';
import { FooterComponent } from '../../../core/components/footer/footer.component';
import { MarketplaceNavComponent } from '../../../shared/components/marketplace-nav/marketplace-nav.component';
import { VideoPlayerComponent } from '../../../shared/components/video-player/video-player.component';
import { ActorMarketplaceService } from '../../../shared/services/actor-marketplace.service';
import { MultipartUploadService, UploadAbortedError } from '../../../shared/services/multipart-upload.service';
import { ToastService } from '../../../shared/services/toast.service';
import { extensionList, hasAllowedExtension } from '../../../shared/models/upload.constants';
import {
  TALENT_VIDEO_ACCEPT, TALENT_VIDEO_EXTENSIONS, TALENT_VIDEO_MAX_BYTES, formatDuration, formatFileSize,
} from '../../../shared/utils/talent-video';
import { uploadErrorMessage } from '../../../shared/utils/upload-error';
import { ActorVideo, ActorVideoStatus } from '../../../shared/models/marketplace.interface';
import { actorVideoStatusClass } from '../../../shared/utils/marketplace-status';
import { marketplaceErrorMessage } from '../../../shared/utils/marketplace-error';

import { ModalBackdropDirective } from '../../../shared/directives/modal-backdrop.directive';
export interface VideoUploadState {
  pct: number;
  error: string | null; // translation key or backend message
  uploading: boolean;
}

type VideoFilter = 'all' | ActorVideoStatus;
type VideoSort = 'newest' | 'oldest' | 'longest';

@Component({
  selector: 'app-actor-videos',
  standalone: true,
  imports: [TalentVideoPreviewComponent, ModalBackdropDirective,
    CommonModule, RouterLink, TranslatePipe,
    HeaderComponent, FooterComponent, MarketplaceNavComponent, VideoPlayerComponent,
  ],
  templateUrl: './actor-videos.component.html',
  styleUrl: '../../../shared/styles/marketplace-page.scss',
  host: { '(document:click)': 'closeActions()' },
})
export class ActorVideosComponent implements OnInit, OnDestroy {
  private readonly marketplace = inject(ActorMarketplaceService);
  private readonly uploader = inject(MultipartUploadService);
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(ToastService);

  readonly videoAccept = TALENT_VIDEO_ACCEPT;
  readonly formatFileSize = formatFileSize;
  readonly formatDuration = formatDuration;

  /** Video awaiting the delete confirmation. */
  confirmDelete = signal<ActorVideo | null>(null);
  deleting = signal(false);
  deleteError = signal<string | null>(null);
  /** While a video is being checked by the server, the list refreshes itself. */
  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  videos   = signal<ActorVideo[]>([]);
  loading  = signal(true);
  error    = signal<string | null>(null);
  uploads  = signal<Partial<Record<number, VideoUploadState>>>({});
  readonly view = signal<'grid' | 'list'>('grid');
  readonly filters: readonly VideoFilter[] = [
    'all', 'approved', 'pending_upload', 'processing', 'pending_review', 'upload_failed', 'rejected',
  ];
  readonly filter = signal<VideoFilter>('all');
  readonly sort = signal<VideoSort>('newest');
  readonly pageSizes = [12, 24, 48];
  readonly pageSize = signal(12);
  readonly page = signal(1);
  readonly actionsId = signal<number | null>(null);
  readonly filteredVideos = computed(() => {
    const filter = this.filter();
    const sort = this.sort();
    return this.videos().filter(video => filter === 'all' || video.status === filter).sort((a, b) => {
      const newest = (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0) || b.id - a.id;
      if (sort === 'oldest') return -newest;
      if (sort === 'longest') return (b.duration_seconds ?? 0) - (a.duration_seconds ?? 0) || newest;
      return newest;
    });
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filteredVideos().length / this.pageSize())));
  readonly firstIndex = computed(() => (this.page() - 1) * this.pageSize());
  readonly pageVideos = computed(() => this.filteredVideos().slice(this.firstIndex(), this.firstIndex() + this.pageSize()));
  /** Signed URL of the video being previewed — cleared on close, never persisted. */
  previewSrc = signal<string | null>(null);

  readonly statusClass = actorVideoStatusClass;

  private controllers = new Map<number, AbortController>();

  /** The yearly actor membership is active (null while unknown): new videos and uploads need it. */
  member = signal<boolean | null>(null);

  ngOnInit(): void {
    this.load();
    this.marketplace.getMembership().subscribe({
      next: (m) => this.member.set(m.actor.active),
      error: () => this.member.set(null),
    });
  }

  ngOnDestroy(): void {
    this.controllers.forEach(c => c.abort());
    this.controllers.clear();
    this.stopPolling();
  }

  load(quiet = false): void {
    if (!quiet) this.loading.set(true);
    this.error.set(null);
    this.marketplace.getMyVideos().subscribe({
      next: (list) => {
        // Deleted and superseded videos aren't the actor's to manage any more.
        this.videos.set(list.filter(v => v.status !== 'removed' && v.status !== 'replaced'));
        this.clampPage();
        this.loading.set(false);
        this.schedulePoll();
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(marketplaceErrorMessage(err) ?? 'marketplace.errors.loadFailed');
      },
    });
  }

  setFilter(filter: VideoFilter): void {
    this.filter.set(filter);
    this.goToPage(1);
  }

  setSort(sort: string): void {
    if (sort !== 'newest' && sort !== 'oldest' && sort !== 'longest') return;
    this.sort.set(sort);
    this.goToPage(1);
  }

  setPageSize(size: string): void {
    const pageSize = Number(size);
    if (!this.pageSizes.includes(pageSize)) return;
    this.pageSize.set(pageSize);
    this.goToPage(1);
  }

  goToPage(page: number): void {
    this.page.set(Math.max(1, Math.min(page, this.pageCount())));
    this.closeActions();
  }

  toggleActions(id: number, event: MouseEvent): void {
    event.stopPropagation();
    this.actionsId.update(open => open === id ? null : id);
  }

  closeActions(): void {
    this.actionsId.set(null);
  }

  private clampPage(): void {
    if (this.page() > this.pageCount()) this.goToPage(this.pageCount());
  }

  /** Slot waiting for a file: the first upload, or a retry after a failed server check (the server's `can_upload` decides). */
  canUpload(v: ActorVideo): boolean {
    return v.can_upload ?? ((v.status === 'pending_upload' || v.status === 'upload_failed') && v.payment_status !== 'Pending' && v.payment_status !== 'Failed');
  }

  /** Deletable once nothing is in flight (not while the server checks it or a fee payment is pending). */
  canDelete(v: ActorVideo): boolean {
    return v.status !== 'processing' && !(v.status === 'pending_upload' && v.payment_status === 'Pending');
  }

  askDelete(v: ActorVideo): void {
    this.deleteError.set(null);
    this.confirmDelete.set(v);
  }

  deleteVideo(): void {
    const v = this.confirmDelete();
    if (!v || this.deleting()) return;
    this.deleting.set(true);
    this.marketplace.deleteVideo(v.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.confirmDelete.set(null);
        this.videos.update(list => list.filter(x => x.id !== v.id));
        this.clampPage();
        this.toast.success('marketplace.videos.deletedNotice');
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.deleteError.set(marketplaceErrorMessage(err) ?? 'marketplace.videos.deleteFailed');
      },
    });
  }

  private schedulePoll(): void {
    this.stopPolling();
    if (this.videos().some(v => v.status === 'processing')) {
      this.pollTimer = setTimeout(() => this.load(true), 5000);
    }
  }

  private stopPolling(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  /**
   * Paid video still waiting for its file (e.g. the actor paid on a hosted page,
   * or left the talent wizard): multipart upload from here.
   */
  onFileSelected(video: ActorVideo, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!hasAllowedExtension(file.name, TALENT_VIDEO_EXTENSIONS)) {
      this.setUpload(video.id, { pct: 0, uploading: false, error: this.translate.instant('uploadErrors.videoType', { types: extensionList(TALENT_VIDEO_EXTENSIONS) }) });
      return;
    }
    if (file.size > TALENT_VIDEO_MAX_BYTES) {
      this.setUpload(video.id, { pct: 0, uploading: false, error: 'marketplace.talent.tooLarge' });
      return;
    }

    this.controllers.get(video.id)?.abort();
    const controller = new AbortController();
    this.controllers.set(video.id, controller);
    this.setUpload(video.id, { pct: 0, uploading: true, error: null });

    this.uploader.upload(file, this.marketplace.videoUploadApi(video.id), {
      signal: controller.signal,
      onProgress: pct => this.setUpload(video.id, { pct, uploading: true, error: null }),
    }).then(() => {
      this.setUpload(video.id, { pct: 100, uploading: false, error: null });
      this.toast.success('feedback.videoUploaded');
      this.load();
    }).catch((err: unknown) => {
      if (err instanceof UploadAbortedError) {
        this.setUpload(video.id, { pct: 0, uploading: false, error: null });
        return;
      }
      this.setUpload(video.id, {
        pct: 0, uploading: false,
        error: uploadErrorMessage(err, 'marketplace.videos.uploadFailed'),
      });
    }).finally(() => {
      if (this.controllers.get(video.id) === controller) this.controllers.delete(video.id);
    });
  }

  cancelUpload(video: ActorVideo): void {
    this.controllers.get(video.id)?.abort();
  }

  preview(v: ActorVideo): void {
    if (v.video_url) this.previewSrc.set(v.video_url);
  }

  closePreview(): void {
    this.previewSrc.set(null);
  }

  private setUpload(id: number, state: VideoUploadState): void {
    this.uploads.update(m => ({ ...m, [id]: state }));
  }
}
