import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ProducerService, DashboardTransaction } from '../../services/producer.service';

@Component({
  selector: 'app-producer-transactions',
  imports: [CommonModule, TranslatePipe],
  template: `
    <section class="history">
      <h2>{{ 'dashboard.transactions.title' | translate }}</h2>
      @if (error()) { <p role="alert">{{ 'wallet.payouts.loadFailed' | translate }}</p> }
      @if (loading()) { <p role="status">{{ 'profile.payments.loading' | translate }}</p> }
      @else if (!error()) {
        <div class="table-wrap bg-[#18181b] border border-[#27272a] rounded-xl overflow-hidden">
          <table>
            <thead><tr>
              <th scope="col">{{ 'dashboard.transactions.movie' | translate }}</th>
              <th scope="col">{{ 'dashboard.transactions.amount' | translate }}</th>
              <th scope="col">{{ 'dashboard.transactions.share' | translate }}</th>
              <th scope="col">{{ 'dashboard.transactions.status' | translate }}</th>
              <th scope="col">{{ 'dashboard.transactions.date' | translate }}</th>
            </tr></thead>
            <tbody>
              @for (row of rows(); track row.id) {
                <tr><td>{{ row.movie_title }}</td><td>RWF {{ row.gross_amount | number }}</td>
                <td>RWF {{ row.producer_earnings | number }}</td>
                <td><span class="badge">{{ 'withdrawals.tabs.' + row.status.toLowerCase() | translate }}</span></td>
                <td>{{ row.date | date:'mediumDate' }}</td></tr>
              } @empty { <tr><td colspan="5">{{ 'profile.payments.empty' | translate }}</td></tr> }
            </tbody>
          </table>
        </div>
      }
      <nav class="pagination" [attr.aria-label]="'dashboard.transactions.title' | translate">
        <button type="button" (click)="load(page() - 1)" [disabled]="loading() || page() <= 1">{{ 'payoutUi.previous' | translate }}</button>
        <button type="button" (click)="load()" [disabled]="loading()">{{ 'payoutUi.refresh' | translate }}</button>
        <button type="button" (click)="load(page() + 1)" [disabled]="loading() || page() >= totalPages()">{{ 'payoutUi.next' | translate }}</button>
      </nav>
    </section>`,
  styles: [`
    .history { margin: 2rem 0; color: #fafafa; } h2 { font-size: 1.2rem; }
    .table-wrap { background: #18181b; border: 1px solid #27272a; border-radius: .75rem; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: .875rem; }
    th, td { padding: 1rem; text-align: left; border-bottom: 1px solid #27272a; }
    th { color: #c3a250; font-weight: 500; } td { color: #d4d4d8; }
    .badge { color: #c3a250; background: #c3a25018; padding: .25rem .65rem; border-radius: 999px; }
    .pagination { display: flex; justify-content: flex-end; gap: .75rem; margin-top: 1rem; }
    button { background: #c3a250; color: #09090b; border: 0; border-radius: .5rem; padding: .6rem .9rem; font-weight: 500; cursor: pointer; }
    button:hover:not(:disabled) { background: #ab893c; } button:disabled { opacity: .5; cursor: not-allowed; }
  `],
})
export class ProducerTransactionsComponent implements OnInit {
  private readonly api = inject(ProducerService);
  rows = signal<DashboardTransaction[]>([]);
  loading = signal(false);
  error = signal(false);
  page = signal(1);
  totalPages = signal(1);
  ngOnInit() { this.load(); }
  load(page = this.page()) {
    this.loading.set(true);
    this.error.set(false);
    this.api.getTransactions(page).subscribe({
      next: data => { this.rows.set(data.results); this.page.set(data.page); this.totalPages.set(data.total_pages); this.loading.set(false); },
      error: () => { this.error.set(true); this.loading.set(false); },
    });
  }
}
