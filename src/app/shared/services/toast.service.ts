import { Injectable, OnDestroy, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export type ToastTone = 'success' | 'error' | 'info';
export interface ToastNotification {
  id: number;
  /** Translation key, or literal text for messages supplied by the API. */
  message: string;
  tone: ToastTone;
  leaving: boolean;
}

@Injectable({ providedIn: 'root' })
export class ToastService implements OnDestroy {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly items = signal<ToastNotification[]>([]);
  readonly notifications = this.items.asReadonly();
  readonly duration = 4000;
  private nextId = 0;
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();

  success(message: string): number { return this.show(message, 'success'); }
  error(message: string): number { return this.show(message, 'error'); }
  info(message: string): number { return this.show(message, 'info'); }

  show(message: string, tone: ToastTone = 'success'): number {
    const id = ++this.nextId;
    if (!this.browser) return id;
    // Keep a burst of feedback within the viewport.
    if (this.items().length >= 3) this.remove(this.items()[0].id);
    this.items.update(items => [...items, { id, message, tone, leaving: false }]);
    this.timers.set(id, setTimeout(() => this.dismiss(id), this.duration));
    return id;
  }

  dismiss(id: number): void {
    if (!this.items().some(item => item.id === id && !item.leaving)) return;
    clearTimeout(this.timers.get(id));
    this.items.update(items => items.map(item => item.id === id ? { ...item, leaving: true } : item));
    this.timers.set(id, setTimeout(() => this.remove(id), 200));
  }

  private remove(id: number): void {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    this.items.update(items => items.filter(item => item.id !== id));
  }

  ngOnDestroy(): void {
    this.timers.forEach(timer => clearTimeout(timer));
    this.timers.clear();
  }
}
