import { computed, signal } from '@angular/core';

export class ReportRequestState {
  private readonly result = signal<{ key: string | null; phase: 'initial' | 'refreshing' | 'ready' | 'error' }>({
    key: null,
    phase: 'initial',
  });

  readonly loading = computed(() => this.result().phase === 'initial' || this.result().phase === 'refreshing');
  readonly refreshing = computed(() => this.result().phase === 'refreshing');
  readonly failed = computed(() => this.result().phase === 'error');

  start(key: string): void {
    this.result.set({ key, phase: this.result().key === null ? 'initial' : 'refreshing' });
  }

  complete(key: string): void { this.result.set({ key, phase: 'ready' }); }

  fail(): void { this.result.update(state => ({ ...state, phase: 'error' })); }

  readyFor(key: string): boolean {
    const result = this.result();
    return result.key === key && result.phase === 'ready';
  }
}
