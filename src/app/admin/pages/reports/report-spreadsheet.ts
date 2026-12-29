import { DestroyRef, inject, signal } from '@angular/core';
import { ToastService } from '../../../shared/services/toast.service';

export class ReportSpreadsheet {
  private readonly toast = inject(ToastService);
  private alive = true;
  readonly busy = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.alive = false; });
  }

  async write(rows: (string | number | null)[][], widths: number[], sheet: string, filename: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const XLSX = await import('xlsx');
      if (!this.alive) return;
      const workbook = XLSX.utils.book_new();
      // SheetJS writes strings as text cells, including strings that begin with '='.
      const worksheet = XLSX.utils.aoa_to_sheet(rows);
      worksheet['!cols'] = widths.map(wch => ({ wch }));
      XLSX.utils.book_append_sheet(workbook, worksheet, sheet);
      XLSX.writeFile(workbook, filename);
    } catch {
      if (this.alive) this.toast.error('admin.reports.workspace.exportFailed');
    } finally {
      this.busy.set(false);
    }
  }
}
