import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { adminPageNumbers } from './admin-page-numbers';

@Component({
  selector: 'app-admin-server-pager',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (totalPages() > 1) {
      <nav [attr.aria-label]="'admin.payments.pagination' | translate">
        <button type="button" [disabled]="page() <= 1" (click)="go(page() - 1)">
          {{ 'admin.payments.prev' | translate }}
        </button>
        @for (number of numbers(); track number === '...' ? 'gap-' + $index : number) {
          @if (number === '...') {
            <span aria-hidden="true">…</span>
          } @else {
            <button type="button" [attr.aria-current]="number === page() ? 'page' : null"
              [attr.aria-label]="'admin.payments.pageNumber' | translate: { page: number }"
              (click)="go(number)">{{ number }}</button>
          }
        }
        <button type="button" [disabled]="page() >= totalPages()" (click)="go(page() + 1)">
          {{ 'admin.payments.next' | translate }}
        </button>
      </nav>
    }
  `,
  styles: `
    nav { display: flex; flex-wrap: wrap; align-items: center; gap: .375rem; padding-block: .75rem; }
    button { min-width: 2.25rem; min-height: 2.25rem; padding-inline: .5rem; border: 1px solid currentColor;
      border-radius: .375rem; color: inherit; }
    button:focus-visible { outline: 2px solid var(--ik-gold); outline-offset: 2px; }
    button[aria-current="page"] { background: var(--ik-gold); border-color: var(--ik-gold); color: #000; }
    button:disabled { opacity: .45; }
  `,
})
export class AdminServerPagerComponent {
  readonly page = input.required<number>();
  readonly totalPages = input.required<number>();
  readonly pageChange = output<number>();
  readonly numbers = computed(() => adminPageNumbers(this.page(), this.totalPages()));

  go(page: number): void {
    if (Number.isInteger(page) && page >= 1 && page <= this.totalPages() && page !== this.page()) {
      this.pageChange.emit(page);
    }
  }
}
