import { ChangeDetectionStrategy, Component, input } from '@angular/core';
@Component({
  selector: 'app-report-metric',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<article><span>{{ label() }}</span><strong [style.color]="accent()">{{ value() }}</strong></article>`,
  styles: `:host { display: block; min-width: 0; } article { height: 100%; padding: 1rem; border: 1px solid var(--ik-border); border-radius: var(--ik-radius); background: var(--ik-surface-raised); display: flex; flex-direction: column; gap: .75rem; } span { color: var(--ik-text-muted); font-size: .75rem; line-height: 1.5; } strong { font-size: clamp(1.125rem, 2vw, 1.5rem); overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }`,
})
export class ReportMetricComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly accent = input('var(--ik-text)');
}
