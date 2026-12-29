import { ChangeDetectionStrategy, Component, input } from '@angular/core';
@Component({
  selector: 'app-report-metric',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<article><span>{{ label() }}</span><strong [style.color]="accent()">{{ value() }}</strong></article>`,
  styleUrl: './report-metric.component.scss',
})
export class ReportMetricComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly accent = input('var(--ik-text)');
}
