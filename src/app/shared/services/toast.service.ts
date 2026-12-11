import { Injectable, OnDestroy, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';
export type ToastParams = Record<string, string | number>;

const TOAST_DURATIONS: Record<ToastTone, number> = {
  success: 4000,
  info: 5000,
  warning: 6500,
  error: 7500,
};
export interface ToastNotification {
  id: number;
  message: string;
  params?: ToastParams;
  tone: ToastTone;
  duration: number;
  leaving: boolean;
}

@Injectable({ providedIn: 'root' })
export class ToastService implements OnDestroy {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly items = signal<ToastNotification[]>([]);
  readonly notifications = this.items.asReadonly();
  private readonly outlets = signal<symbol[]>([]);
  readonly activeOutlet = computed(() => this.outlets().at(-1) ?? null);
  private nextId = 0;
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();

  success(message: string, params?: ToastParams): number { return this.show(message, 'success', params); }
  error(message: string, params?: ToastParams): number { return this.show(message, 'error', params); }
  warning(message: string, params?: ToastParams): number { return this.show(message, 'warning', params); }
  info(message: string, params?: ToastParams): number { return this.show(message, 'info', params); }

  /** A native modal makes the page-level outlet inert while it is open. */
  useModalOutlet(outlet: symbol): () => void {
    this.outlets.update(outlets => [...outlets, outlet]);
    return () => this.outlets.update(outlets => outlets.filter(item => item !== outlet));
  }

  show(message: string, tone: ToastTone = 'success', params?: ToastParams): number {
    const duplicate = this.items().find(item => !item.leaving && item.message === message && item.tone === tone
      && Object.keys(item.params ?? {}).length === Object.keys(params ?? {}).length
      && Object.entries(params ?? {}).every(([key, value]) => item.params?.[key] === value));
    if (duplicate) return duplicate.id;
    const id = ++this.nextId;
    if (!this.browser) return id;
    // Keep a burst of feedback within the viewport.
    if (this.items().length >= 3) this.remove(this.items()[0].id);
    const duration = TOAST_DURATIONS[tone];
    this.items.update(items => [...items, { id, message, params, tone, duration, leaving: false }]);
    this.timers.set(id, setTimeout(() => this.dismiss(id), duration));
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
