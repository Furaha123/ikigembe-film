import { AdminServerPagerComponent } from '../../../shared/components/admin-server-pager.component';
import { ReportTablePageDirective } from '../report-table-page.directive';
import { ChangeDetectionStrategy, Component, input, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminCmsService } from '../../../services/admin-cms.service';
import { AD_PLACEMENTS, AdPerformance } from '../../../../shared/models/cms.interface';
import { inclusiveCalendarStart, kigaliDateString, validCalendarRange } from '../../../../shared/utils/local-date';

interface CampaignQuery {
  start: string;
  end: string;
  placement: string;
}

@Component({
  selector: 'app-ad-performance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.analytics]': 'paginate()' },
  imports: [AdminServerPagerComponent, ReportTablePageDirective, CommonModule, TranslatePipe],
  templateUrl: './ad-performance.component.html',
  styleUrl: './ad-performance.component.scss',
})
export class AdPerformanceComponent {
  readonly paginate = input(false);
  private readonly cms = inject(AdminCmsService);
  private readonly destroyRef = inject(DestroyRef);
  readonly placements = AD_PLACEMENTS;
  private readonly today = kigaliDateString();
  readonly draft = signal<CampaignQuery>({ start: inclusiveCalendarStart(this.today, 30), end: this.today, placement: '' });
  readonly result = signal<{ query: CampaignQuery; rows: AdPerformance[] } | null>(null);
  readonly loading = signal(false);
  readonly exporting = signal(false);
  readonly loadFailed = signal(false);
  readonly exportFailed = signal(false);
  readonly valid = computed(() => {
    const { start, end } = this.draft();
    return validCalendarRange(start, end, end) && Date.parse(end) - Date.parse(start) <= 365 * 86_400_000;
  });
  readonly pending = computed(() => {
    const result = this.result();
    const draft = this.draft();
    return !!result && (result.query.start !== draft.start || result.query.end !== draft.end
      || result.query.placement !== draft.placement);
  });
  readonly canExport = computed(() => this.valid() && !!this.result()?.rows.length
    && !this.pending() && !this.loading() && !this.exporting() && !this.loadFailed());

  edit(key: keyof CampaignQuery, value: string): void {
    this.draft.update(query => ({ ...query, [key]: value }));
  }

  loadPerformance(): void {
    if (this.loading() || !this.valid()) return;
    const query = this.draft();
    this.loading.set(true);
    this.loadFailed.set(false);
    this.exportFailed.set(false);
    this.result.set(null);
    this.cms.adPerformance(query.start, query.end, query.placement).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: rows => {
        this.result.set({ query, rows });
        this.loading.set(false);
      },
      error: () => {
        this.loadFailed.set(true);
        this.loading.set(false);
      },
    });
  }

  exportCsv(): void {
    const result = this.result();
    if (!result || !this.canExport()) return;
    const { start, end, placement } = result.query;
    this.exporting.set(true);
    this.exportFailed.set(false);
    this.cms.exportAdPerformance(start, end, placement).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `ad-performance_${start}_${end}_${placement || 'all'}.csv`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.exporting.set(false);
      },
      error: () => {
        this.exportFailed.set(true);
        this.exporting.set(false);
      },
    });
  }
}
