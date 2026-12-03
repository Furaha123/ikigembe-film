import { DOCUMENT, DatePipe } from '@angular/common';
import { Component, computed, inject, ViewEncapsulation } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';
import { ContractService, SignedContractDetail } from '../../services/contract.service';

type ReaderState =
  | { state: 'loading' | 'error' }
  | { state: 'ready'; contract: SignedContractDetail };

@Component({
  selector: 'app-signed-contract',
  imports: [DatePipe, RouterLink, TranslatePipe],
  templateUrl: './signed-contract.component.html',
  styleUrl: './signed-contract.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class SignedContractComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly contracts = inject(ContractService);
  private readonly document = inject(DOCUMENT);

  private readonly dashboardEntry = this.route.queryParamMap.pipe(
    map(params => params.get('from') === 'dashboard'),
    distinctUntilChanged(),
  );
  readonly fromDashboard = toSignal(this.dashboardEntry);
  private readonly routeId = toSignal(this.route.paramMap.pipe(map(params => params.get('id'))));
  readonly history = toSignal(this.dashboardEntry.pipe(
    switchMap(fromDashboard => fromDashboard
      ? of(null)
      : this.contracts.getSignedContracts().pipe(catchError(() => of(null)))),
  ));
  readonly selectedId = computed(() => {
    const id = this.routeId();
    return this.history()?.some(version => String(version.id) === id) ? id : '';
  });

  readonly reader = toSignal(this.route.paramMap.pipe(
    switchMap(params => {
      const id = params.get('id') ?? '';
      if (!/^[1-9][0-9]*$/.test(id)) return of<ReaderState>({ state: 'error' });
      return this.contracts.getSignedContract(id).pipe(
        map((contract): ReaderState => ({ state: 'ready', contract })),
        catchError(() => of<ReaderState>({ state: 'error' })),
        startWith<ReaderState>({ state: 'loading' }),
      );
    }),
  ), { initialValue: { state: 'loading' } as ReaderState });

  print(): void {
    this.document.defaultView?.print();
  }

  selectVersion(id: string): void {
    void this.router.navigate(['/producer/contracts/signed', id]);
  }
}
