import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, ElementRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { EMPTY, Subject, catchError, map, of, switchMap, tap, timer } from 'rxjs';
import { ADMIN_ASSIGN, ADMIN_CREATE, ADMIN_FULL } from '../../../core/access/admin-access';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../shared/services/toast.service';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { AdminAccountSearchResult, AdminAuthorization, AdminService } from '../../services/admin.service';
import { CreateAdminDialogComponent } from '../users/create-admin-dialog.component';

@Component({
  selector: 'app-admin-access',
  imports: [DatePipe, ReactiveFormsModule, RouterLink, TranslatePipe, CreateAdminDialogComponent],
  templateUrl: './admin-access.component.html',
  styleUrl: './admin-access.component.scss',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
})
export class AdminAccessComponent implements OnInit, HasUnsavedChanges {
  private readonly auth = inject(AuthService);
  private readonly api = inject(AdminService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(ToastService);
  private readonly searchRequests = new Subject<{ query: string; delay: number } | null>();
  private readonly searchInput = viewChild.required<ElementRef<HTMLInputElement>>('searchInput');
  private readonly overview = viewChild<ElementRef<HTMLElement>>('overview');
  private readonly confirmation = viewChild.required<ElementRef<HTMLDialogElement>>('confirmation');

  readonly canCreate = computed(() => this.auth.hasPermission(ADMIN_CREATE));
  readonly canAssign = computed(() => this.auth.hasPermission(ADMIN_ASSIGN));
  readonly canViewAudit = computed(() => this.auth.hasPermission(ADMIN_FULL));
  readonly search = new FormControl('', { nonNullable: true });
  readonly searchState = signal<'idle' | 'searching' | 'results' | 'empty' | 'error'>('idle');
  readonly matches = signal<AdminAccountSearchResult[]>([]);
  readonly authorization = signal<AdminAuthorization | null>(null);
  readonly account = computed(() => this.authorization()?.account);
  readonly dateJoined = signal<string | null>(null);
  readonly readOnlyReason = computed(() => this.authorization()?.read_only_reason);
  readonly choices = computed(() => this.authorization()?.grantable_groups ?? []);
  readonly groups = signal<string[]>([]);
  readonly savedGroups = computed(() => this.authorization()?.groups ?? []);
  readonly added = computed(() => this.groups().filter(group => !this.savedGroups().includes(group)));
  readonly removed = computed(() => this.savedGroups().filter(group => !this.groups().includes(group)));
  readonly dirty = computed(() => this.added().length > 0 || this.removed().length > 0);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly lookupError = signal('');
  readonly saveError = signal('');
  readonly refreshError = signal(false);
  readonly groupDescriptions: Readonly<Partial<Record<string, string>>> = {
    'Finance Reviewer': 'admin.access.reviewerHelp',
    'Payout Approver': 'admin.access.approverHelp',
  };

  ngOnInit(): void {
    this.searchRequests.pipe(
      switchMap(request => {
        if (!request) return EMPTY;
        return timer(request.delay).pipe(
          switchMap(() => this.api.searchAdminAccounts(request.query)),
          map(matches => ({ matches, failed: false })),
          catchError(() => of({ matches: [], failed: true })),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ matches, failed }) => {
      this.matches.set(matches);
      this.searchState.set(failed ? 'error' : matches.length ? 'results' : 'empty');
    });

    this.search.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(value => {
      this.lookupError.set('');
      const query = value.trim();
      this.requestSearch(query.length >= 2 && !/^#?\d+$/.test(query) ? { query, delay: 300 } : null);
    });

    const id = Number(this.route.snapshot.queryParamMap.get('id'));
    if (Number.isSafeInteger(id) && id > 0) this.load(id);
  }

  lookup(): void {
    const query = this.search.value.trim();
    if (!this.canAssign() || this.loading() || this.saving() || !query) return;
    if (/^#?\d+$/.test(query)) {
      const id = Number(query.replace(/^#/, ''));
      if (Number.isSafeInteger(id) && id > 0) this.load(id, true);
      else this.lookupError.set('admin.access.invalidId');
      return;
    }
    if (this.searchState() !== 'results') this.requestSearch({ query, delay: 0 });
  }

  load(id: number, focusOverview = false): void {
    if (!this.canAssign() || this.loading() || this.saving() || !this.confirmSwitch()) return;
    this.requestSearch(null);
    this.lookupError.set('');
    this.loading.set(true);
    this.api.getAdminAuthorization(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: authorization => {
        const changedAccount = this.account()?.id !== id;
        this.applyAuthorization(authorization);
        if (changedAccount) {
          this.dateJoined.set(null);
          this.loadCreationDate(id);
        }
        this.updateAccountUrl(id);
        this.search.setValue(authorization.account.email || authorization.account.name || String(id), { emitEvent: false });
        this.loading.set(false);
        if (focusOverview) requestAnimationFrame(() => this.overview()?.nativeElement.focus());
      },
      error: error => {
        this.lookupError.set(this.lookupErrorMessage(error));
        this.loading.set(false);
      },
    });
  }

  clearSelection(): void {
    if (this.loading() || this.saving() || !this.confirmSwitch()) return;
    this.resetSearch();
    this.authorization.set(null);
    this.dateJoined.set(null);
    this.groups.set([]);
    this.saveError.set('');
    this.refreshError.set(false);
    this.updateAccountUrl(null);
  }

  resetSearch(): void {
    this.search.setValue('');
    this.searchInput().nativeElement.focus();
  }

  adminCreated(id: number): void {
    this.toast.success('admin.access.created');
    if (this.canAssign() && !this.dirty()) this.load(id, true);
  }

  toggle(group: string, selected: boolean): void {
    if (!this.canAssign() || this.saving() || this.loading() || this.readOnlyReason() || !this.choices().includes(group)) return;
    this.groups.update(groups => selected ? [...new Set([...groups, group])] : groups.filter(value => value !== group));
  }

  discard(): void {
    this.groups.set(this.savedGroups());
    this.saveError.set('');
  }

  reviewChanges(): void {
    if (this.canSave()) this.confirmation().nativeElement.showModal();
  }

  save(): void {
    const account = this.account();
    if (!account || !this.canSave() || !this.confirmation().nativeElement.open) return;
    this.confirmation().nativeElement.close();
    this.saving.set(true);
    this.saveError.set('');
    this.refreshError.set(false);

    this.api.setAdminGroups(account.id, this.groups(), this.savedGroups()).pipe(
      tap(({ groups }) => {
        this.authorization.update(current => current ? { ...current, groups } : current);
        this.groups.set(groups);
        this.toast.success('admin.access.saved');
      }),
      switchMap(() => this.api.getAdminAuthorization(account.id).pipe(
        catchError(() => {
          this.refreshError.set(true);
          return of(null);
        }),
      )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: authorization => {
        if (authorization) this.applyAuthorization(authorization);
        this.saving.set(false);
      },
      error: error => {
        const current = this.authorization();
        const body: unknown = error instanceof HttpErrorResponse ? error.error : null;
        if (current && error instanceof HttpErrorResponse && error.status === 409 &&
            body && typeof body === 'object' && 'groups' in body && Array.isArray(body.groups) &&
            body.groups.every((group: unknown): group is string => typeof group === 'string')) {
          this.authorization.set({ ...current, groups: body.groups });
          this.saveError.set('admin.access.conflict');
        } else {
          this.saveError.set(apiErrorMessage(error) ?? 'admin.access.failed');
        }
        this.saving.set(false);
      },
    });
  }

  initials(account: AdminAccountSearchResult): string {
    const words = (account.name || account.email || '?').trim().split(/\s+/);
    return words.length > 1
      ? (Array.from(words[0])[0] + Array.from(words[words.length - 1])[0]).toLocaleUpperCase()
      : Array.from(words[0]).slice(0, 2).join('').toLocaleUpperCase();
  }

  hasUnsavedChanges(): boolean {
    return this.dirty() || this.saving();
  }

  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  private canSave(): boolean {
    return this.canAssign() && !this.saving() && !this.loading() && !this.refreshError() &&
      !this.readOnlyReason() && this.dirty();
  }

  private confirmSwitch(): boolean {
    return !this.dirty() || window.confirm(this.translate.instant('admin.access.switchConfirm'));
  }

  private requestSearch(request: { query: string; delay: number } | null): void {
    this.matches.set([]);
    this.searchState.set(request ? 'searching' : 'idle');
    this.searchRequests.next(request);
  }

  private loadCreationDate(id: number): void {
    if (!this.auth.hasPermission(ADMIN_FULL)) return;
    this.api.getUsers({ search: '#' + id, role: 'Admin', status: '', auth_method: '' }, 1, 10)
      .pipe(catchError(() => EMPTY), takeUntilDestroyed(this.destroyRef)).subscribe(page => {
        if (this.account()?.id === id) this.dateJoined.set(page.results.find(user => user.id === id)?.date_joined ?? null);
      });
  }

  private applyAuthorization(authorization: AdminAuthorization): void {
    this.authorization.set(authorization);
    this.groups.set(authorization.groups);
    this.saveError.set('');
    this.refreshError.set(false);
  }

  private updateAccountUrl(id: number | null): void {
    void this.router.navigate([], {
      relativeTo: this.route, queryParams: { id }, queryParamsHandling: 'merge', replaceUrl: true,
    });
  }

  private lookupErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 404) return 'admin.access.notFound';
      if (error.status === 403) return 'admin.access.ineligible';
    }
    return 'admin.access.lookupFailed';
  }
}
