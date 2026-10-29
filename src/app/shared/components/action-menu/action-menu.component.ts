import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Component, DestroyRef, ElementRef, PLATFORM_ID, ViewChild, inject, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

export interface ActionMenuItem {
  id: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
}

/** Native top-layer popover avoids clipping inside scrolling cards and tables. */
@Component({
  selector: 'app-action-menu',
  imports: [TranslatePipe],
  templateUrl: './action-menu.component.html',
  styleUrl: './action-menu.component.scss',
})
export class ActionMenuComponent {
  readonly menuId = input.required<string>();
  readonly label = input.required<string>();
  readonly items = input.required<ActionMenuItem[]>();
  readonly selected = output<{ id: string; event: Event }>();
  readonly isOpen = signal(false);
  @ViewChild('trigger') private trigger!: ElementRef<HTMLButtonElement>;
  @ViewChild('menu') private menu!: ElementRef<HTMLElement>;

  constructor() {
    const doc = inject(DOCUMENT);
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      const dismiss = (event: Event) => {
        if (!this.menu?.nativeElement.contains(event.target as Node)) this.close();
      };
      // Capture also catches scrolling inside the surrounding table container.
      doc.addEventListener('scroll', dismiss, true);
      const resize = () => this.close();
      doc.defaultView?.addEventListener('resize', resize);
      inject(DestroyRef).onDestroy(() => {
        doc.removeEventListener('scroll', dismiss, true);
        doc.defaultView?.removeEventListener('resize', resize);
      });
    }
  }

  toggle(event: Event) {
    event.stopPropagation();
    if (this.menu.nativeElement.matches(':popover-open')) this.close(true);
    else this.open();
  }

  private open(last = false) {
    const menu = this.menu.nativeElement;
    menu.showPopover();
    this.isOpen.set(true);
    const rect = this.trigger.nativeElement.getBoundingClientRect();
    const viewport = menu.ownerDocument.documentElement;
    const x = Math.max(8, Math.min(rect.right - menu.offsetWidth, viewport.clientWidth - menu.offsetWidth - 8));
    const below = rect.bottom + 6;
    const y = below + menu.offsetHeight <= viewport.clientHeight - 8 ? below : Math.max(8, rect.top - menu.offsetHeight - 6);
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    const buttons = this.buttons();
    buttons[last ? buttons.length - 1 : 0]?.focus();
  }

  close(restoreFocus = false) {
    if (!this.menu?.nativeElement.matches(':popover-open')) return;
    this.menu.nativeElement.hidePopover();
    this.isOpen.set(false);
    if (restoreFocus) this.trigger.nativeElement.focus();
  }

  syncOpen(event: Event) {
    this.isOpen.set((event as Event & { newState: string }).newState === 'open');
  }

  choose(item: ActionMenuItem, event: Event) {
    event.stopPropagation();
    if (item.disabled) return;
    this.close(true);
    this.selected.emit({ id: item.id, event });
  }

  triggerKey(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    event.stopPropagation();
    this.open(event.key === 'ArrowUp');
  }

  menuKey(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      this.close(true);
      return;
    }
    const buttons = this.buttons();
    const index = buttons.indexOf(this.menu.nativeElement.ownerDocument.activeElement as HTMLButtonElement);
    let next: number;
    switch (event.key) {
      case 'ArrowDown': next = (index + 1) % buttons.length; break;
      case 'ArrowUp': next = (index - 1 + buttons.length) % buttons.length; break;
      case 'Home': next = 0; break;
      case 'End': next = buttons.length - 1; break;
      default: return;
    }
    event.preventDefault();
    buttons[next]?.focus();
  }

  private buttons(): HTMLButtonElement[] {
    return Array.from(this.menu.nativeElement.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'));
  }
}
