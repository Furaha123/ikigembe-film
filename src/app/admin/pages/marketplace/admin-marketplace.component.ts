import { castingReference } from '../../../shared/utils/marketplace-status';
import { AdminServerPagerComponent } from '../../shared/components/admin-server-pager.component';
import { ToastService } from '../../../shared/services/toast.service';
import { Component, OnInit, OnDestroy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { Observable, Subscription } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminMarketplaceService } from '../../services/admin-marketplace.service';
import { AdminInfoComponent } from '../../shared/components/admin-info.component';
import { AdminSectionTabsComponent } from '../../shared/components/admin-section-tabs.component';
import { VideoPlayerComponent } from '../../../shared/components/video-player/video-player.component';
import { ProducerIdentityComponent } from '../../../shared/components/producer-identity/producer-identity.component';
import {
  ActorVideo, ActorVideoStatus, CastingCall, CastingCallStatus, CastingProducer,
} from '../../../shared/models/marketplace.interface';
import { marketplaceErrorMessage } from '../../../shared/utils/marketplace-error';

import { ModalBackdropDirective } from '../../../shared/directives/modal-backdrop.directive';
import { ActionMenuComponent, ActionMenuItem } from '../../../shared/components/action-menu/action-menu.component';
type Tab = 'videos' | 'casting';

interface ReasonDialog {
  kind: 'remove-video' | 'remove-call';
  id: number;
  title: string;
  required: boolean;
}

/** Videos go live when the server's upload checks pass; admins only take them down afterwards. */
const VIDEO_STATUSES: ActorVideoStatus[] = [
  'approved', 'removed', 'processing', 'upload_failed', 'pending_upload', 'replaced',
];

/** Casting calls publish once paid; admins only take them down afterwards. */
const CALL_STATUSES: (CastingCallStatus | '')[] = ['', 'published', 'draft', 'closed', 'removed'];

@Component({
  selector: 'app-admin-marketplace',
  standalone: true,
  imports: [AdminServerPagerComponent, AdminInfoComponent, ModalBackdropDirective, CommonModule, RouterLink, TranslatePipe, VideoPlayerComponent, AdminSectionTabsComponent, ProducerIdentityComponent, ActionMenuComponent],
  templateUrl: './admin-marketplace.component.html',
  styleUrls: [
    '../movies/admin-movies.component.scss',
    './admin-marketplace.component.scss',
  ],
})
export class AdminMarketplaceComponent implements OnInit, OnDestroy {
  readonly reference = castingReference;
  private readonly toast = inject(ToastService);
  private readonly marketplace = inject(AdminMarketplaceService);

  readonly videoStatuses = VIDEO_STATUSES;
  readonly callStatuses  = CALL_STATUSES;

  tab = signal<Tab>('videos');

  // ── Videos ────────────────────────────────────────────
  videos        = signal<ActorVideo[]>([]);
  videoStatus   = signal<ActorVideoStatus>('approved');
  videoPage     = signal(1);
  videoPages    = signal(0);
  videoTotal    = signal<number | null>(null);
  videosLoading = signal(false);
  videoSearch   = signal('');

  videoCounts    = signal<Partial<Record<ActorVideoStatus, number>>>({});
  countsLoading  = signal(true);


  /** Avatar letters: "Uwase Aline" → "UA"; the id's first digit when the actor has no name. */
  actorInitials(v: ActorVideo): string {
    const words = (v.actor_name ?? '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return String(v.actor_id).slice(0, 1);
    return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0].slice(0, 2)).toUpperCase();
  }

  kpiApproved   = computed(() => this.videoCounts()['approved'] ?? null);
  kpiProcessing = computed(() => this.videoCounts()['processing'] ?? null);
  kpiRemoved    = computed(() => this.videoCounts()['removed'] ?? null);
  kpiTotal    = computed(() => {
    const c = this.videoCounts();
    const vals = Object.values(c) as number[];
    return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  });

  // ── Casting calls ─────────────────────────────────────
  calls        = signal<CastingCall[]>([]);
  callStatus   = signal<CastingCallStatus | ''>('');
  callPage     = signal(1);
  callPages    = signal(0);
  callTotal    = signal<number | null>(null);
  callsLoading = signal(false);
  callSearch   = signal('');
  appliedCallSearch = signal('');
  callProducer = signal('');
  callProducers = signal<CastingProducer[]>([]);
  private callRequest?: Subscription;
  private videoRequest?: Subscription;
  private videoSearchTimer?: ReturnType<typeof setTimeout>;

  // ── Shared dialog state ───────────────────────────────
  private videoError = signal<string | null>(null);
  private callError = signal<string | null>(null);
  error = computed(() => this.tab() === 'videos' ? this.videoError() : this.callError());
  actionId       = signal<number | null>(null);
  reasonDialog   = signal<ReasonDialog | null>(null);
  reason         = signal('');
  reasonError    = signal<string | null>(null);
  previewSrc     = signal<string | null>(null);
  readonly reviewedVideoId = signal<number | null>(null);
  readonly reviewedCallId = signal<number | null>(null);

  videoActions(video: ActorVideo): ActionMenuItem[] {
    const items: ActionMenuItem[] = [];
    if (video.video_url) items.push({ id: 'preview', label: 'marketplace.common.watch' });
    items.push({ id: 'review', label: this.reviewedVideoId() === video.id ? 'moderationActions.closeReview' : 'moderationActions.review' });
    if (video.status !== 'removed') items.push({ id: 'remove', label: 'admin.marketplace.remove', danger: true });
    return items.map(item => ({ ...item, disabled: this.actionId() !== null }));
  }

  callActions(call: CastingCall): ActionMenuItem[] {
    const items: ActionMenuItem[] = [{ id: 'review', label: this.reviewedCallId() === call.id ? 'moderationActions.closeReview' : 'moderationActions.review' }];
    if (call.status !== 'removed') items.push({ id: 'remove', label: 'admin.marketplace.remove', danger: true });
    return items.map(item => ({ ...item, disabled: this.actionId() !== null }));
  }

  runVideoAction(video: ActorVideo, action: { id: string; event: Event }): void {
    if (!this.videoActions(video).some(item => item.id === action.id && !item.disabled)) return;
    if (action.id === 'preview') this.preview(video);
    else if (action.id === 'review') this.reviewedVideoId.set(this.reviewedVideoId() === video.id ? null : video.id);
    else if (action.id === 'remove') this.openReason('remove-video', video.id, video.title);
  }

  runCallAction(call: CastingCall, action: { id: string; event: Event }): void {
    if (!this.callActions(call).some(item => item.id === action.id && !item.disabled)) return;
    if (action.id === 'review') this.reviewedCallId.set(this.reviewedCallId() === call.id ? null : call.id);
    else if (action.id === 'remove') this.openReason('remove-call', call.id, this.reference(call));
  }

  closeReason(): void { if (this.actionId() === null) this.reasonDialog.set(null); }

  // ─────────────────────────────────────────────────────
  ngOnInit(): void {
    this.loadVideos(1);
  }

  ngOnDestroy(): void {
    clearTimeout(this.videoSearchTimer);
    this.callRequest?.unsubscribe();
    this.videoRequest?.unsubscribe();
  }

  searchVideos(value: string): void {
    this.videoSearch.set(value);
    this.videoRequest?.unsubscribe();
    this.videoError.set(null);
    this.videosLoading.set(true);
    clearTimeout(this.videoSearchTimer);
    this.videoSearchTimer = setTimeout(() => this.loadVideos(1), 250);
  }

  searchCalls(): void {
    this.appliedCallSearch.set(this.callSearch().trim());
    this.loadCalls(1);
  }

  setCallProducer(value: string): void {
    this.callProducer.set(value);
    this.loadCalls(1);
  }

  resetCallFilters(): void {
    this.callProducer.set('');
    this.callSearch.set('');
    this.appliedCallSearch.set('');
    this.loadCalls(1);
  }

  setTab(t: Tab): void {
    this.tab.set(t);
    if (t === 'casting' && this.calls().length === 0) this.loadCalls(1);
  }

  // ── Video status pill ─────────────────────────────────
  setVideoStatus(s: ActorVideoStatus): void {
    this.videoStatus.set(s);
    this.videoSearch.set('');
    this.loadVideos(1);
  }

  // ── Casting status pill ───────────────────────────────
  setCallStatus(s: CastingCallStatus | ''): void {
    this.callStatus.set(s);
    this.loadCalls(1);
  }

  loadVideos(page = this.videoPage()): void {
    clearTimeout(this.videoSearchTimer);
    this.videoRequest?.unsubscribe();
    this.videoError.set(null);
    this.videosLoading.set(true);
    const query = this.videoSearch().trim();
    const request = query ? this.marketplace.listActorVideos(this.videoStatus(), page, query)
      : this.marketplace.listActorVideos(this.videoStatus(), page);
    this.videoRequest = request.subscribe({
      next: (res) => {
        this.videoCounts.set(res.status_counts ? { approved: 0, processing: 0, removed: 0, ...res.status_counts } : {});
        this.countsLoading.set(false);
        this.videos.set(res.results);
        this.videoPage.set(res.page);
        this.videoPages.set(res.total_pages);
        this.videoTotal.set(res.total_results);
        this.videosLoading.set(false);
      },
      error: (err: HttpErrorResponse) => { this.videosLoading.set(false); this.countsLoading.set(false); this.videoError.set(this.errorKey(err)); },
    });
  }

  loadCalls(page = this.callPage()): void {
    this.callRequest?.unsubscribe();
    this.callError.set(null);
    this.callsLoading.set(true);
    this.callRequest = this.marketplace.listCastingCalls(this.callStatus(), page, this.callProducer(), this.appliedCallSearch()).subscribe({
      next: (res) => {
        this.calls.set(res.results);
        this.callPage.set(res.page);
        this.callPages.set(res.total_pages);
        this.callTotal.set(res.total_results);
        this.callProducers.set(res.producers ?? []);
        this.callsLoading.set(false);
      },
      error: (err: HttpErrorResponse) => { this.callsLoading.set(false); this.callError.set(this.errorKey(err)); },
    });
  }

  // ── Remove ───────────────────────────────────
  openReason(kind: ReasonDialog['kind'], id: number, title: string): void {
    this.reason.set('');
    this.reasonError.set(null);
    this.reasonDialog.set({ kind, id, title, required: kind === 'remove-call' });
  }

  confirmReason(): void {
    const d = this.reasonDialog();
    if (!d || this.actionId() !== null) return;
    const reason = this.reason().trim();
    if (d.required && !reason) { this.reasonError.set('admin.marketplace.reasonRequired'); return; }
    const req: Observable<unknown> = d.kind === 'remove-video'
      ? this.marketplace.removeVideo(d.id, reason || undefined)
      : this.marketplace.removeCastingCall(d.id, reason);

    this.actionId.set(d.id);
    req.subscribe({
      next: () => {
        this.toast.success('feedback.moderationSaved');
        this.actionId.set(null);
        this.reasonDialog.set(null);
        if (d.kind === 'remove-call') {
          this.loadCalls();
        } else {
          this.loadVideos();
        }
      },
      error: (err: HttpErrorResponse) => {
        this.actionId.set(null);
        const body = err.error as { reason?: string } | null;
        this.reasonError.set(marketplaceErrorMessage(err) ?? body?.reason ?? 'marketplace.errors.actionFailed');
      },
    });
  }

  preview(v: ActorVideo): void {
    if (v.video_url) this.previewSrc.set(v.video_url);
  }

  // ── Badge helpers ─────────────────────────────────────
  videoBadge(status: ActorVideoStatus): string {
    const map: Partial<Record<ActorVideoStatus, string>> = {
      approved:       'badge-approved',
      rejected:       'badge-rejected',
      removed:        'badge-removed',
      pending_review: 'badge-review',
      processing:     'badge-processing',
      pending_upload: 'badge-upload',
      upload_failed:  'badge-rejected',
      replaced:       'badge-removed',
    };
    return map[status] ?? 'badge-review';
  }

  callBadge(status: CastingCallStatus): string {
    const map: Partial<Record<CastingCallStatus, string>> = {
      published:      'badge-approved',
      removed:        'badge-rejected',
      rejected:       'badge-rejected',
      closed:         'badge-removed',
      draft:          'badge-upload',
      pending_review: 'badge-review',
    };
    return map[status] ?? 'badge-review';
  }

  statusPillClass(s: ActorVideoStatus, active: ActorVideoStatus): string {
    const base = s === active ? 'pill pill--active' : 'pill';
    const color = s === 'approved' ? 'pill--green'
      : s === 'removed'        ? 'pill--slate'
      : s === 'processing'     ? 'pill--blue'
      : 'pill--gray';
    return `${base} ${color}`;
  }

  callPillClass(s: CastingCallStatus | '', active: CastingCallStatus | ''): string {
    const base = s === active ? 'pill pill--active' : 'pill';
    const color = s === '' ? 'pill--slate'
      : s === 'published' ? 'pill--green'
      : s === 'removed'   ? 'pill--red'
      : s === 'closed'    ? 'pill--slate'
      : 'pill--amber';
    return `${base} ${color}`;
  }

  private errorKey(err: HttpErrorResponse): string {
    return marketplaceErrorMessage(err) ?? 'marketplace.errors.actionFailed';
  }
}
