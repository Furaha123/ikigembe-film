import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map, of, switchMap } from 'rxjs';
import { ContractService } from '../../../services/contract.service';
import { ContractFlowService } from '../contract-flow.service';
import { KIGALI_TIME_ZONE } from '../../../../shared/utils/film-status';

type AgreementState = 'loading' | 'active' | 'expiring' | 'expired' | 'inactive' | 'error';

@Component({
  selector: 'app-contract-success',
  imports: [RouterLink, TranslatePipe],
  templateUrl: './contract-success.component.html',
  styleUrl: './contract-success.component.scss',
})
export class ContractSuccessComponent implements OnInit {
  private readonly contracts = inject(ContractService);
  private readonly flow = inject(ContractFlowService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly state = signal<AgreementState>('loading');
  readonly expiresAt = signal<string | null>(null);
  readonly approved = computed(() => this.state() === 'active' || this.state() === 'expiring');

  ngOnInit(): void {
    this.flow.reset();
    this.contracts.getStatus().pipe(
      switchMap(status => {
        if (status.has_active_contract && status.expires_at) {
          const expiry = Date.parse(status.expires_at);
          if (!Number.isFinite(expiry)) return of({ state: 'error' as const, expiry: null });
          if (expiry <= Date.now()) return of({ state: 'expired' as const, expiry: status.expires_at });
          return of({
            state: status.days_remaining !== null && status.days_remaining <= 30 ? 'expiring' as const : 'active' as const,
            expiry: status.expires_at,
          });
        }
        if (!status.latest_contract_id) return of({ state: 'inactive' as const, expiry: null });
        return this.contracts.getSignedContract(String(status.latest_contract_id)).pipe(
          map(contract => {
            const expiry = Date.parse(contract.effective_until);
            if (contract.status === 'expired' || (contract.status === 'active' && expiry <= Date.now())) {
              return { state: 'expired' as const, expiry: Number.isFinite(expiry) ? contract.effective_until : null };
            }
            return { state: 'inactive' as const, expiry: null };
          }),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: result => {
        this.expiresAt.set(result.expiry);
        this.state.set(result.state);
      },
      error: () => this.state.set('error'),
    });
  }

  formatDate(iso: string): string {
    const language = this.translate.getCurrentLang();
    const locale = language === 'rw' ? 'rw-RW' : language === 'fr' ? 'fr' : 'en-GB';
    return new Intl.DateTimeFormat(locale, { timeZone: KIGALI_TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
  }
}
