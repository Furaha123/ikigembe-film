import { castingReference } from '../../../shared/utils/marketplace-status';
import { AdSlotComponent } from '../../../shared/components/ad-slot/ad-slot.component';
import {
  Component, DestroyRef, OnInit, inject, signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, Subscription, debounceTime, distinctUntilChanged } from 'rxjs';
import { HeaderComponent } from '../../../core/components/header/header.component';
import { FooterComponent } from '../../../core/components/footer/footer.component';
import { MarketplaceNavComponent } from '../../../shared/components/marketplace-nav/marketplace-nav.component';
import { ProducerIdentityComponent } from '../../../shared/components/producer-identity/producer-identity.component';
import { ActorMarketplaceService } from '../../../shared/services/actor-marketplace.service';
import { CastingAvailabilityFilter, CastingCall, CastingProducer } from '../../../shared/models/marketplace.interface';
import { marketplaceErrorMessage } from '../../../shared/utils/marketplace-error';
import { castingIsOpen } from '../../../shared/utils/marketplace-status';

@Component({
  selector: 'app-casting-calls',
  standalone: true,
  imports: [AdSlotComponent, CommonModule, ReactiveFormsModule, RouterLink, TranslatePipe, HeaderComponent, FooterComponent, MarketplaceNavComponent, ProducerIdentityComponent],
  templateUrl: './casting-calls.component.html',
  styleUrls: ['../../../shared/styles/marketplace-page.scss', './casting-calls.component.scss'],
})
export class CastingCallsComponent implements OnInit {
  readonly reference = castingReference;
  readonly availabilityOptions: readonly CastingAvailabilityFilter[] = ['all', 'open', 'expired'];
  readonly availability = signal<CastingAvailabilityFilter>('all');

  isOpen(call: CastingCall): boolean {
    return call.is_open ?? castingIsOpen(call);
  }

  private readonly marketplace = inject(ActorMarketplaceService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);

  private readonly searchSubject = new Subject<string>();
  private request?: Subscription;

  calls       = signal<CastingCall[]>([]);
  page        = signal(1);
  totalPages  = signal(0);
  total       = signal(0);
  loading     = signal(true);
  error       = signal<string | null>(null);
  searchValue = signal('');
  producers = signal<CastingProducer[]>([]);
  brokenPosters = signal<ReadonlySet<number>>(new Set());

  filters = this.fb.nonNullable.group({
    producer: [''],
  });

  ngOnInit(): void {
    this.destroy.onDestroy(() => this.request?.unsubscribe());
    const qp = this.route.snapshot.queryParamMap;
    const initSearch   = qp.get('search') ?? '';
    const initPage     = Number(qp.get('page') ?? '1') || 1;

    this.searchValue.set(initSearch);
    const status = qp.get('status');
    if (status === 'open' || status === 'expired') this.availability.set(status);
    this.filters.patchValue({ producer: qp.get('producer') ?? '' });
    this.load(initPage, initSearch);

    this.searchSubject.pipe(
      debounceTime(450),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroy),
    ).subscribe(q => {
      this.updateUrl(1, q);
      this.load(1, q);
    });
  }

  onSearchInput(value: string): void {
    this.searchValue.set(value);
    this.searchSubject.next(value);
  }

  clearSearch(): void {
    this.onSearchInput('');
  }

  applyFilters(): void {
    this.updateUrl(1, this.searchValue());
    this.load(1);
  }

  resetFilters(): void {
    this.filters.reset();
    this.availability.set('all');
    this.searchValue.set('');
    this.updateUrl(1, '');
    this.load(1, '');
  }

  changeAvailability(status: CastingAvailabilityFilter): void {
    this.availability.set(status);
    this.applyFilters();
  }

  posterFailed(id: number): void {
    this.brokenPosters.update(ids => new Set([...ids, id]));
  }

  load(page: number, search = this.searchValue()): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.page.set(page);
    this.request = this.marketplace.getCastingCalls(
      page, search || undefined, undefined, undefined, this.filters.controls.producer.value || undefined, this.availability(),
    ).subscribe({
      next: (res) => {
        this.calls.set(res.results);
        this.page.set(res.page);
        this.totalPages.set(res.total_pages);
        this.total.set(res.total_results);
        this.producers.set(res.producers ?? []);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set(marketplaceErrorMessage(err) ?? 'marketplace.errors.loadFailed');
      },
    });
  }

  changePage(page: number): void {
    this.updateUrl(page, this.searchValue());
    this.load(page);
  }

  private updateUrl(page: number, search: string): void {
    const f = this.filters.getRawValue();
    const queryParams: Record<string, string | number | null> = {
      search: null, gender: null, location: null, producer: null, page: null,
      status: this.availability() === 'all' ? null : this.availability(),
    };
    if (search)     queryParams['search']   = search;
    if (f.producer) queryParams['producer'] = f.producer;
    if (page > 1)   queryParams['page']     = page;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
