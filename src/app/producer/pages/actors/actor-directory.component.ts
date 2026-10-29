import { Component, DestroyRef, OnDestroy, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Subject, catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { CastingService } from '../../services/casting.service';
import {
  DirectoryActor, DirectoryFilters, MembershipStatus, Paginated,
} from '../../../shared/models/marketplace.interface';
import { ActionMenuComponent, ActionMenuItem } from '../../../shared/components/action-menu/action-menu.component';
import { marketplaceErrorMessage } from '../../../shared/utils/marketplace-error';

/** Directory access as this page uses it: open or not, and until when. */
export interface DirectoryAccess {
  active: boolean;
  expires_at: string | null;
}

/** A producer plan or an old directory pass opens the directory; it lasts until the later of the two. */
export function directoryAccessOf(m: MembershipStatus): DirectoryAccess {
  const ends = [m.producer.plan ? m.producer.expires_at : null, m.producer.legacy_search_until]
    .filter((d): d is string => !!d)
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
  return { active: m.producer.can_view_directory, expires_at: ends[0] ?? null };
}

/** Only the single search term and page are restored; removed filters cannot hide actors. */
export function filtersFromParams(params: ParamMap): DirectoryFilters {
  const f: DirectoryFilters = {};
  const q = params.get('q')?.trim() || params.get('location')?.trim();
  if (q) f.q = q.slice(0, 100);
  const page = Number(params.get('page'));
  if (Number.isInteger(page) && page > 1) f.page = page;
  return f;
}

/** URL query params for the filters (empty ones left out). */
export function filtersToParams(f: DirectoryFilters): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (f.q?.trim()) out['q'] = f.q.trim().slice(0, 100);
  if (f.page && Number.isInteger(f.page) && f.page > 1) out['page'] = f.page;
  return out;
}

/** "21–40" for a page of the server's results (non-last pages are full). */
export function visibleRange(res: Paginated<unknown>): { from: number; to: number } | null {
  if (!res.results.length) return null;
  const isLast = res.page >= res.total_pages;
  const from = isLast ? res.total_results - res.results.length + 1 : (res.page - 1) * res.results.length + 1;
  return { from, to: from + res.results.length - 1 };
}

/**
 * Actor directory (/producer/actors).
 * Nothing is requested until `actor-search/access/` reports an active pass;
 * without one the page points to My Access. A 403 later means the pass ended.
 * Search runs on the server, one page at a time, with filters kept in the URL.
 */
@Component({
  selector: 'app-actor-directory',
  standalone: true,
  imports: [ActionMenuComponent, CommonModule, ReactiveFormsModule, RouterLink, TranslatePipe],
  templateUrl: './actor-directory.component.html',
  styleUrls: ['../../../shared/styles/marketplace-page.scss', './actor-directory.component.scss'],
})
export class ActorDirectoryComponent implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly casting = inject(CastingService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);

  failedThumbnails = signal<Set<number>>(new Set());

  access        = signal<DirectoryAccess | null>(null);
  accessLoading = signal(true);
  /** Set when the plan ended mid-session (a 403 from a directory call, or the expiry passed). */
  expired       = signal(false);

  actors      = signal<DirectoryActor[]>([]);
  page        = signal(1);
  totalPages  = signal(0);
  totalCount  = signal(0);
  range       = signal<{ from: number; to: number } | null>(null);
  searching   = signal(false);
  error       = signal<string | null>(null);

  filters = this.fb.nonNullable.group({
    q: [''],
  });

  /** Each search replaces the one before it (switchMap cancels the stale request). */
  private readonly searches = new Subject<DirectoryFilters>();
  private expiryTimer?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    const initial = filtersFromParams(this.route.snapshot.queryParamMap);
    this.filters.patchValue({ q: initial.q ?? '' }, { emitEvent: false });
    this.page.set(initial.page ?? 1);

    this.searches.pipe(
      switchMap(f => this.casting.searchActors(f).pipe(
        map(res => ({ res, err: null as HttpErrorResponse | null })),
        catchError((err: HttpErrorResponse) => of({ res: null, err })),
      )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ res, err }) => {
      this.searching.set(false);
      if (!this.access()?.active) return;
      if (err || !res) { this.handleError(err!); return; }
      this.failedThumbnails.set(new Set());
      this.actors.set(res.results);
      this.page.set(res.page);
      this.totalPages.set(res.total_pages);
      this.totalCount.set(res.total_results);
      this.range.set(visibleRange(res));
    });

    // Search by name or location after a pause; submission searches immediately.
    this.filters.controls.q.valueChanges.pipe(
      debounceTime(400),
      map(v => v.trim()),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => { if (this.access()?.active) this.search(1); });

    this.checkAccess();
  }

  ngOnDestroy(): void {
    clearTimeout(this.expiryTimer);
  }

  checkAccess(): void {
    this.accessLoading.set(true);
    this.casting.getMembership().pipe(map(directoryAccessOf)).subscribe({
      next: (a) => {
        this.access.set(a);
        this.accessLoading.set(false);
        if (a.active) {
          this.expired.set(false);
          this.scheduleExpiry(a.expires_at);
          this.search(this.page());
        }
      },
      error: (err: unknown) => {
        this.accessLoading.set(false);
        this.access.set({ active: false, expires_at: null });
        this.error.set(marketplaceErrorMessage(err) ?? 'marketplace.errors.loadFailed');
      },
    });
  }

  search(page = 1): void {
    if (!this.access()?.active) return;
    const v = this.filters.getRawValue();
    const f: DirectoryFilters = {
      q: v.q.trim().slice(0, 100),
      page,
    };
    this.searching.set(true);
    this.error.set(null);
    void this.router.navigate([], { relativeTo: this.route, queryParams: filtersToParams(f), replaceUrl: true });
    this.searches.next(f);
  }

  resetFilters(): void {
    this.filters.reset({}, { emitEvent: false });
    this.search(1);
  }

  actorActions(actor: DirectoryActor): ActionMenuItem[] {
    const items: ActionMenuItem[] = [{ id: 'profile', label: 'marketplace.apply.viewProfile' }];
    if (actor.contact_email) items.push({ id: 'invite', label: 'directoryTable.inviteEmail' });
    return items;
  }

  runActorAction(actor: DirectoryActor, action: { id: string; event: Event }) {
    if (!this.access()?.active) return;
    if (action.id === 'profile') void this.router.navigate(['/producer/actors', actor.id]);
    if (action.id === 'invite' && actor.contact_email && isPlatformBrowser(this.platformId)) {
      window.location.href = `mailto:${encodeURIComponent(actor.contact_email)}?subject=${encodeURIComponent('Ikigembe casting invitation')}`;
    }
  }

  thumbnailFailed(id: number) {
    this.failedThumbnails.update(ids => new Set([...ids, id]));
  }

  /** A 403 means the plan is gone (expired mid-session): drop the restricted data and show the renewal path. */
  private handleError(err: HttpErrorResponse, done?: () => void): void {
    done?.();
    if (err?.status === 403) {
      this.endAccess();
      return;
    }
    this.error.set(marketplaceErrorMessage(err) ?? 'marketplace.errors.loadFailed');
  }

  private endAccess(): void {
    clearTimeout(this.expiryTimer);
    this.expired.set(true);
    this.access.set({ active: false, expires_at: null });
    this.actors.set([]);
    this.range.set(null);
  }

  /** Hide contact details as soon as the window ends; the server refuses further calls anyway. */
  private scheduleExpiry(expiresAt: string | null): void {
    clearTimeout(this.expiryTimer);
    if (!expiresAt || !isPlatformBrowser(this.platformId)) return;
    const ms = new Date(expiresAt).getTime() - Date.now();
    if (!Number.isFinite(ms)) return;
    if (ms <= 0) { this.endAccess(); return; }
    this.expiryTimer = setTimeout(() => this.scheduleExpiry(expiresAt), Math.min(ms, 2147483647));
  }
}
