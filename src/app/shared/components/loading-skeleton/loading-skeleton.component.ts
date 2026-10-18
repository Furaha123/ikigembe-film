import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/** Decorative placeholder; the containing region owns its accessible busy state. */
@Component({
  selector: 'app-loading-skeleton',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="skeleton" [class.chart]="variant === 'chart'" aria-hidden="true">
      @for (height of heights; track $index) {
        <div class="placeholder" [style.height]="variant === 'chart' ? height + '%' : '56px'"></div>
      }
    </div>
  `,
  styles: `
    :host { display: block; width: 100%; }
    .skeleton { display: flex; flex-direction: column; gap: var(--ik-space-2); }
    .placeholder { background: var(--ik-surface-raised); border-radius: var(--ik-radius); animation: pulse 1.5s ease-in-out infinite; }
    .chart { height: 240px; flex-direction: row; align-items: end; }
    .chart .placeholder { flex: 1; }
    @keyframes pulse { 50% { opacity: .4; } }
    @media (prefers-reduced-motion: reduce) { .placeholder { animation: none; } }
  `,
})
export class LoadingSkeletonComponent {
  @Input() variant: 'rows' | 'chart' = 'rows';
  readonly heights = [60, 80, 50, 95, 70, 85, 55];
}
