import { Component, ElementRef, HostListener, Input, Output, EventEmitter, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-month-picker',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  templateUrl: './month-picker.component.html',
  styleUrl: './month-picker.component.scss',
})
export class MonthPickerComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  @Input({ required: true }) value = '';
  @Input() emptyLabel = 'datePicker.selectMonthYear';
  @Output() valueChange = new EventEmitter<string>();
  readonly open = signal(false);
  readonly months = Array.from({ length: 12 }, (_, i) => i);
  year: number | null = new Date().getFullYear();

  get selectedMonth(): number { return Number(this.value.slice(5, 7)) - 1; }
  get selectedYear(): number { return Number(this.value.slice(0, 4)); }
  get validYear(): boolean { return Number.isInteger(this.year) && this.year! >= 1 && this.year! <= 9999; }

  toggle(): void {
    if (this.open()) { this.close(); return; }
    this.year = this.selectedYear || new Date().getFullYear();
    this.open.set(true);
    setTimeout(() => {
      if (this.open()) {
        const root = this.host.nativeElement;
        (root.querySelector<HTMLButtonElement>('.month-option[aria-pressed="true"]') ?? root.querySelector<HTMLButtonElement>('.month-option'))?.focus();
      }
    });
  }

  choose(month: number): void {
    if (!this.validYear) return;
    this.valueChange.emit(`${String(this.year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}`);
    this.close(true);
  }

  changeYear(delta: number): void {
    this.year = Math.min(9999, Math.max(1, (this.year || this.selectedYear) + delta));
  }

  close(restoreFocus = false): void {
    this.open.set(false);
    if (restoreFocus) this.host.nativeElement.querySelector<HTMLButtonElement>('.month-trigger')?.focus();
  }

  onMonthKey(event: KeyboardEvent, month: number): void {
    const delta: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 };
    let target: number;
    if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = 11;
    else if (delta[event.key] !== undefined) target = (month + delta[event.key] + 12) % 12;
    else return;
    event.preventDefault();
    this.host.nativeElement.querySelectorAll<HTMLButtonElement>('.month-option')[target]?.focus();
  }

  @HostListener('document:click', ['$event'])
  onOutsideClick(event: MouseEvent): void {
    if (!this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  @HostListener('keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (!this.open()) return;
    event.preventDefault();
    event.stopPropagation();
    this.close(true);
  }

  @HostListener('focusout', ['$event'])
  onFocusOut(event: FocusEvent): void {
    if (!this.host.nativeElement.contains(event.relatedTarget as Node | null)) this.close();
  }
}
