import { AdminPermissionState } from '../../../core/access/admin-permission-state';
import { ADMIN_FULL } from '../../../core/access/admin-access';
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { TranslatePipe } from '@ngx-translate/core';
import { environment } from '../../../../environments/environment';
import { apiErrorMessage, firstFieldError } from '../../../shared/utils/api-error';

export interface FeeRule {
  id: number;
  gateway: 'demo' | 'pawapay' | 'dpo';
  percent: string;
  fixed: number;
  returned_on_refund: boolean;
  effective_from: string;
  source_note: string;
  created_by: string | null;
  created_at: string;
}

const URL = `${environment.apiUrl}/admin/dashboard/finance/fee-rules/`;

/**
 * Provider fee rules (append-only history). Live gateways' rules give ESTIMATED fees; the demo rule is the
 * simulated provider's fee. A new rule applies to payments completed from its start; recorded fees never change.
 */
@Component({
  selector: 'app-provider-fee-rules',
  imports: [CommonModule, FormsModule, TranslatePipe],
  template: `
    <section class="fee-card" aria-labelledby="fee-rules-title">
      <header class="card-heading">
      <h2 id="fee-rules-title">{{ 'admin.fees.rulesTitle' | translate }}</h2>
      <p class="muted" id="fee-rules-hint">{{ 'admin.fees.rulesHint' | translate }}</p>
      @if (rounding()) { <p class="muted">{{ 'admin.fees.rounding' | translate: { rule: rounding() } }}</p> }
      </header>

      <div aria-live="polite">
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        @if (saved()) { <p class="success" role="status">{{ 'admin.fees.ruleSaved' | translate }}</p> }
      </div>

      @if (canMutate()) {
      <form (ngSubmit)="save()" class="fee-rule-form" aria-describedby="fee-rules-hint">
        <div class="fee-field">
          <label for="fr-gateway">{{ 'admin.fees.gateway' | translate }}</label>
          <select id="fr-gateway" name="gateway" [(ngModel)]="gateway">
            <option value="demo">{{ 'admin.fees.gatewayLabel.demo' | translate }}</option>
            <option value="pawapay">{{ 'admin.fees.gatewayLabel.pawapay' | translate }}</option>
            <option value="dpo">{{ 'admin.fees.gatewayLabel.dpo' | translate }}</option>
          </select>
        </div>
        <div class="fee-field">
          <label for="fr-percent">{{ 'admin.fees.percentLabel' | translate }}</label>
          <input id="fr-percent" name="percent" type="number" min="0" max="20" step="0.001" [(ngModel)]="percent" required />
        </div>
        <div class="fee-field">
          <label for="fr-fixed">{{ 'admin.fees.fixedLabel' | translate }}</label>
          <input id="fr-fixed" name="fixed" type="number" min="0" step="1" [(ngModel)]="fixed" required />
        </div>
        <div class="fee-field">
          <label for="fr-source">{{ 'admin.fees.sourceLabel' | translate }}</label>
          <input id="fr-source" name="source" type="text" maxlength="300" [(ngModel)]="sourceNote" required
                 [placeholder]="'admin.fees.sourcePlaceholder' | translate" />
        </div>
        <div class="form-footer">
          @if (gateway === 'demo') {
            <label class="check"><input type="checkbox" name="returned" [(ngModel)]="returnedOnRefund" /> {{ 'admin.fees.returnsOnRefund' | translate }}</label>
          }
          <button type="submit" class="brand-button" [disabled]="busy()" [attr.aria-busy]="busy()">
            <span aria-hidden="true">+</span> {{ 'admin.fees.addRule' | translate }}
          </button>
        </div>
      </form>
      }

      <div class="rule-history">
      @if (rules().length === 0) {
        <p class="muted">{{ 'admin.fees.noRules' | translate }}</p>
      } @else {
        <div class="table-wrap">
          <table class="ledger">
            <thead><tr>
              <th scope="col">{{ 'admin.fees.gateway' | translate }}</th>
              <th scope="col" class="num">%</th>
              <th scope="col" class="num">{{ 'admin.fees.fixed' | translate }}</th>
              <th scope="col">{{ 'admin.fees.from' | translate }}</th>
              <th scope="col">{{ 'admin.fees.source' | translate }}</th>
            </tr></thead>
            <tbody>
              @for (r of rules(); track r.id) {
                <tr>
                  <td>{{ 'admin.fees.gatewayLabel.' + r.gateway | translate }}@if (r.returned_on_refund) { · {{ 'admin.fees.returnsOnRefund' | translate }} }</td>
                  <td class="num">{{ r.percent }}</td>
                  <td class="num">{{ r.fixed | number }}</td>
                  <td>{{ r.effective_from | date:'medium' }}</td>
                  <td class="muted">{{ r.source_note }}@if (r.created_by) { · {{ r.created_by }} }</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      </div>
    </section>
  `,
  styleUrl: './provider-fee-rules.component.scss',
})
export class ProviderFeeRulesComponent implements OnInit {
  private readonly auth = inject(AdminPermissionState);
  canMutate(): boolean { return this.auth.hasPermission(ADMIN_FULL); }
  private readonly http = inject(HttpClient);

  rules = signal<FeeRule[]>([]);
  rounding = signal('');
  error = signal<string | null>(null);
  saved = signal(false);
  busy = signal(false);

  gateway: FeeRule['gateway'] = 'demo';
  percent = 0;
  fixed = 0;
  returnedOnRefund = false;
  sourceNote = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.http.get<{ results: FeeRule[]; rounding: string }>(URL).subscribe({
      next: ({ results, rounding }) => { this.rules.set(results); this.rounding.set(rounding); },
      error: (err: unknown) => this.error.set(apiErrorMessage(err) ?? 'Could not load the fee rules.'),
    });
  }

  save(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.saved.set(false);
    this.http.post<FeeRule>(URL, {
      gateway: this.gateway, percent: String(this.percent), fixed: Math.round(this.fixed),
      returned_on_refund: this.gateway === 'demo' && this.returnedOnRefund, source_note: this.sourceNote.trim(),
    }).subscribe({
      next: () => { this.busy.set(false); this.saved.set(true); this.sourceNote = ''; this.load(); },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(firstFieldError(err) ?? apiErrorMessage(err) ?? 'Could not save the rule.');
      },
    });
  }
}
