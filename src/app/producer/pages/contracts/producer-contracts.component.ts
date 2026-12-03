import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, of, switchMap } from 'rxjs';
import { ContractService, ContractStatus, SignedContractSummary } from '../../services/contract.service';

@Component({
  selector: 'app-producer-contracts',
  standalone: true,
  imports: [DatePipe, RouterLink, TranslatePipe],
  templateUrl: './producer-contracts.component.html',
  styleUrl: './producer-contracts.component.scss',
})
export class ProducerContractsComponent implements OnInit {
  private readonly contractService  = inject(ContractService);

  status    = signal<ContractStatus | null>(null);
  loading   = signal(true);
  error     = signal(false);
  history = signal<SignedContractSummary[] | null>(null);
  historyError = signal(false);

  readonly expiring = computed(() => {
    const days = this.status()?.days_remaining;
    return days != null && days <= 30;
  });

  readonly activeContractId = computed(() => {
    const status = this.status();
    return status?.has_active_contract ? status.contract_id : null;
  });

  readonly earlierAgreements = computed(() => {
    const activeId = this.activeContractId();
    return this.history()?.filter(contract => contract.id !== activeId) ?? null;
  });

  readonly activeDetail = toSignal(toObservable(this.activeContractId).pipe(
    switchMap(id => id === null
      ? of(null)
      : this.contractService.getSignedContract(String(id)).pipe(catchError(() => of(null)))),
  ));

  ngOnInit() {
    this.contractService.getSignedContracts().subscribe({
      next: (contracts) => this.history.set(contracts),
      error: () => this.historyError.set(true),
    });
    this.contractService.getStatus().subscribe({
      next:  (s) => { this.status.set(s); this.loading.set(false); },
      error: ()  => { this.error.set(true); this.loading.set(false); },
    });
  }
}
