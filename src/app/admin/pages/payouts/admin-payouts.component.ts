import { Component } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminSectionTabsComponent } from '../../shared/components/admin-section-tabs.component';
import { AdminWithdrawalsComponent } from '../withdrawals/admin-withdrawals.component';

/** Producer payouts are exclusively on-demand withdrawal requests. */
@Component({
  selector: 'app-admin-payouts',
  standalone: true,
  imports: [TranslatePipe, AdminSectionTabsComponent, AdminWithdrawalsComponent],
  templateUrl: './admin-payouts.component.html',
  styleUrls: ['./admin-payouts.component.scss'],
})
export class AdminPayoutsComponent {}
