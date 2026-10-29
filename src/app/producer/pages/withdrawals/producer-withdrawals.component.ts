import { Component, inject, OnInit, signal, computed } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ProducerService, ProducerWithdrawal } from '../../services/producer.service';
import { apiErrorMessage } from '../../../shared/utils/api-error';

type FilterTab = 'All' | 'Pending' | 'Approved' | 'Processing' | 'Completed' | 'Rejected' | 'Failed';

/** Producer withdrawal history, including provider processing and failure states. */
@Component({
  selector: 'app-producer-withdrawals',
  imports: [TranslatePipe, CommonModule, RouterLink],
  templateUrl: './producer-withdrawals.component.html',
  styleUrl: './producer-withdrawals.component.scss'
})
export class ProducerWithdrawalsComponent implements OnInit {
  private readonly producerService = inject(ProducerService);

  withdrawals = signal<ProducerWithdrawal[]>([]);
  isLoading = signal(true);
  activeFilter = signal<FilterTab>('All');
  page = signal(1);
  totalPages = signal(1);
  error = signal('');

  tabs: FilterTab[] = ['All', 'Processing', 'Completed', 'Failed', 'Pending', 'Approved', 'Rejected'];

  counts = computed(() => {
    const all = this.withdrawals();
    return {
      All: all.length,
      Pending: all.filter(w => w.status === 'Pending').length,
      Approved: all.filter(w => w.status === 'Approved').length,
      Processing: all.filter(w => w.status === 'Processing').length,
      Failed: all.filter(w => w.status === 'Failed').length,
      Completed: all.filter(w => w.status === 'Completed').length,
      Rejected: all.filter(w => w.status === 'Rejected').length,
    };
  });

  filtered = computed(() => {
    const f = this.activeFilter();
    return f === 'All' ? this.withdrawals() : this.withdrawals().filter(w => w.status === f);
  });

  ngOnInit() {
    this.load();
  }

  load(page = this.page()) {
    this.isLoading.set(true);
    this.error.set('');
    this.producerService.getWithdrawals(page).subscribe({
      next: (data) => {
        const list: ProducerWithdrawal[] = Array.isArray(data) ? data : data.results ?? [];
        this.withdrawals.set(list);
        this.page.set(page);
        this.totalPages.set(Math.max(1, data.total_pages ?? 1));
        this.isLoading.set(false);
      },
      error: (err: unknown) => { this.error.set(apiErrorMessage(err) ?? 'wallet.payouts.loadFailed'); this.isLoading.set(false); },
    });
  }

  statusClass(status: string): string {
    return status.toLowerCase();
  }
}
