import { Directive, computed, input, linkedSignal } from '@angular/core';

export const REPORT_PAGE_SIZE = 5;

@Directive({
  selector: '[reportTablePage]',
  exportAs: 'reportTablePage',
})
export class ReportTablePageDirective<T> {
  readonly items = input.required<readonly T[] | undefined>({ alias: 'reportTablePage' });
  readonly page = linkedSignal(() => {
    this.items();
    return 1;
  });
  readonly size = REPORT_PAGE_SIZE;
  readonly total = computed(() => this.items()?.length ?? 0);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.size)));
  readonly offset = computed(() => (this.page() - 1) * this.size);
  readonly rows = computed(() => this.items()?.slice(this.offset(), this.offset() + this.size) ?? []);

  goTo(page: number): void {
    if (Number.isInteger(page) && page >= 1 && page <= this.totalPages()) this.page.set(page);
  }
}
