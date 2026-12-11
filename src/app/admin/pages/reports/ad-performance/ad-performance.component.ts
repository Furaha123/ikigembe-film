import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminCmsService } from '../../../services/admin-cms.service';
import { AD_PLACEMENTS, AdPerformance } from '../../../../shared/models/cms.interface';
import { ToastService } from '../../../../shared/services/toast.service';
import { toLocalDateString } from '../../../../shared/utils/local-date';

@Component({
  selector: 'app-ad-performance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './ad-performance.component.html',
  styleUrl: './ad-performance.component.scss',
})
export class AdPerformanceComponent {
  private readonly cms = inject(AdminCmsService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  readonly placements = AD_PLACEMENTS;
  placement = '';
  readonly performance = signal<AdPerformance[] | null>(null);
  readonly reportsBusy = signal(false);
  reportStart = this.inputDate(-29);
  reportEnd = this.inputDate(0);

  private inputDate(offset: number): string {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return toLocalDateString(date);
  }

  loadPerformance(exportCsv = false): void {
    if (this.reportsBusy() || !this.reportStart || !this.reportEnd) return;
    if (this.reportStart > this.reportEnd) {
      this.toast.error('Choose an end date on or after the start date.');
      return;
    }
    this.reportsBusy.set(true);
    const failed = () => {
      this.reportsBusy.set(false);
      this.toast.error('Ad performance could not be loaded.');
    };
    if (exportCsv) {
      this.cms.exportAdPerformance(this.reportStart, this.reportEnd, this.placement).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: blob => {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = 'ad-performance.csv';
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          this.reportsBusy.set(false);
        },
        error: failed,
      });
      return;
    }
    this.cms.adPerformance(this.reportStart, this.reportEnd, this.placement).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: rows => { this.performance.set(rows); this.reportsBusy.set(false); },
      error: failed,
    });
  }

}
