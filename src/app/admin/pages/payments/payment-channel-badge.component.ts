import { Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LedgerRow } from '../../services/admin-payments.service';

@Component({
  selector: 'app-payment-channel-badge',
  imports: [TranslatePipe],
  template: `
    @let row = payment();
    @let simulated = row.simulated || row.gateway === 'demo';
    @let channel = row.payment_channel ?? (simulated ? 'demo' : row.gateway === 'pawapay' ? 'momo' : 'unknown');
    <span class="payment-channels">
      <span class="payment-channel" [class.momo]="channel === 'momo'" [class.card]="channel === 'card'">
        {{ 'admin.payments.channel.' + channel | translate }}
      </span>
      @if (simulated && channel !== 'demo') {
        <span class="payment-channel">
          {{ 'admin.payments.channel.demo' | translate }}
        </span>
      }
    </span>
  `,
  styles: `
    .payment-channels { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.375rem; }
    .payment-channel {
      padding: 0.125rem 0.5rem;
      border: 1px solid #3f3f46;
      border-radius: 999px;
      background: #27272a;
      color: #d4d4d8;
      font-size: 0.75rem;
      font-weight: 600;
    }
    .momo { border-color: #134e4a; background: #042f2e; color: #99f6e4; }
    .card { border-color: #312e81; background: #1e1b4b; color: #c7d2fe; }
  `,
})
export class PaymentChannelBadgeComponent {
  readonly payment = input.required<Pick<LedgerRow, 'gateway' | 'payment_channel' | 'simulated'>>();
}
