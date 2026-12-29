import { Component, DestroyRef, LOCALE_ID, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, formatDate } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, combineLatest, distinctUntilChanged, map, merge, startWith, switchMap } from 'rxjs';
import { castingPublicationClass, castingPublicationState, castingReference } from '../../../../shared/utils/marketplace-status';
import { formatKigali, kigaliInputValue } from '../../../../shared/utils/film-status';
import { TranslatePipe } from '@ngx-translate/core';
import { CastingService } from '../../../services/casting.service';
import { VideoPlayerComponent } from '../../../../shared/components/video-player/video-player.component';
import { CastingApplication, CastingCall, DirectoryVideo } from '../../../../shared/models/marketplace.interface';
import { marketplaceErrorMessage } from '../../../../shared/utils/marketplace-error';

import { ModalBackdropDirective } from '../../../../shared/directives/modal-backdrop.directive';
/**
 * Applicants to one of my casting calls: a contact table (who applied, when, their note and audition
 * videos) — producers don't manage application statuses here. Two entries: /producer/casting/:id
 * (that call) and /producer/applications (pick a call; `?call=<id>`).
 */
@Component({
  selector: 'app-casting-applications',
  standalone: true,
  imports: [ModalBackdropDirective, CommonModule, RouterLink, TranslatePipe, VideoPlayerComponent],
  templateUrl: './casting-applications.component.html',
  styleUrls: ['../../../../shared/styles/marketplace-page.scss', '../../../../shared/styles/casting-management-table.scss', './casting-applications.component.scss'],
})
export class CastingApplicationsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly casting = inject(CastingService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly locale = inject(LOCALE_ID);
  private readonly reloadCalls = new Subject<void>();
  private readonly retry = new Subject<number | null>();
  readonly reference = castingReference;
  readonly publicationState = castingPublicationState;
  readonly publicationClass = castingPublicationClass;

  /** Picker mode (/producer/applications) versus one fixed call. */
  pickerMode   = false;
  calls        = signal<CastingCall[]>([]);
  callId       = signal<number | null>(null);
  call         = computed(() => this.calls().find(c => c.id === this.callId()) ?? null);
  search = signal('');
  matching = computed(() => {
    const term = this.search().trim().toLowerCase();
    return this.calls().filter(c => [this.reference(c), c.title, kigaliInputValue(c.published_at).slice(0, 10),
      formatKigali(c.published_at), c.published_at ? formatDate(c.published_at, 'mediumDate', this.locale, '+0200') : '']
      .some(value => value.toLowerCase().includes(term)));
  });

  applications = signal<CastingApplication[]>([]);
  expandedId = signal<number | null>(null);
  loading      = signal(true);
  error        = signal<string | null>(null);
  /** Video being previewed; its signed URL is dropped when the preview closes. */
  preview      = signal<DirectoryVideo | null>(null);

  ngOnInit(): void {
    this.pickerMode = !this.route.snapshot.paramMap.has('id');
    const owned = this.reloadCalls.pipe(
      startWith(undefined),
      switchMap(() => this.casting.getMyCalls().pipe(
        map(list => { this.calls.set(list); return list; }),
        catchError((err: unknown) => {
          if (this.pickerMode) {
            this.loading.set(false);
            this.error.set(marketplaceErrorMessage(err) ?? 'marketplace.errors.loadFailed');
          }
          return EMPTY;
        }),
      )),
    );
    const selected = this.pickerMode
      ? combineLatest([owned, this.route.queryParamMap]).pipe(map(([list, params]) => {
        const requested = params.get('call');
        if (requested === null) {
          const first = list.find(c => c.status === 'published' || c.status === 'closed' || c.published_at) ?? list[0];
          if (!first) return null;
          void this.router.navigate([], {
            relativeTo: this.route, queryParams: { call: first.id }, queryParamsHandling: 'merge', replaceUrl: true,
          });
          return first.id;
        }
        const id = Number(requested);
        return /^\d+$/.test(requested) && list.some(c => c.id === id) ? id : 0;
      }))
      : this.route.paramMap.pipe(map(params => Number(params.get('id')) || 0));

    if (!this.pickerMode) owned.pipe(takeUntilDestroyed(this.destroyRef)).subscribe();

    merge(selected.pipe(distinctUntilChanged()), this.retry).pipe(
      switchMap(id => {
        this.callId.set(id || null);
        this.loading.set(!!id);
        this.error.set(id === 0 ? 'marketplace.casting.notFound' : null);
        this.applications.set([]);
        this.expandedId.set(null);
        this.preview.set(null);
        if (!id) return EMPTY;
        return this.casting.getApplications(id).pipe(catchError((err: unknown) => {
          this.loading.set(false);
          this.error.set(marketplaceErrorMessage(err) ?? 'marketplace.errors.loadFailed');
          return EMPTY;
        }));
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(list => { this.applications.set(list); this.loading.set(false); });
  }

  /** Avatar letters from the stage name ("Grace Akimana" → "GA"); "?" for an unnamed actor. */
  initials(name: string | null): string {
    const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0].slice(0, 2);
    return letters.toUpperCase();
  }

  select(id: number, picker: HTMLDetailsElement): void {
    picker.open = false;
    picker.querySelector('summary')?.focus();
    this.search.set('');
    if (this.route.snapshot.queryParamMap.get('call') !== String(id)) {
      void this.router.navigate([], { relativeTo: this.route, queryParams: { call: id }, queryParamsHandling: 'merge' });
    }
  }

  onPickerKey(event: KeyboardEvent, picker: HTMLDetailsElement): void {
    if (!picker.open || !['Escape', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Escape') {
      picker.open = false;
      picker.querySelector('summary')?.focus();
      return;
    }
    const options = Array.from(picker.querySelectorAll<HTMLButtonElement>('.app-option'));
    const index = options.findIndex(option => option === event.target);
    const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? options.length - 1 : index - 1;
    if (next < 0) picker.querySelector('input')?.focus();
    else options[Math.min(next, options.length - 1)]?.focus();
  }

  loadApplications(): void {
    this.retry.next(this.callId());
  }

  retryCalls(): void {
    this.error.set(null);
    this.loading.set(true);
    this.reloadCalls.next();
  }
}
