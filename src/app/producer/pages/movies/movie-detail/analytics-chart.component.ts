import { isPlatformBrowser } from '@angular/common';
import { Component, ElementRef, PLATFORM_ID, effect, inject, input, viewChild } from '@angular/core';
import {
  Chart, BarController, BarElement, CategoryScale, LineController, LineElement,
  LinearScale, PointElement, Tooltip,
} from 'chart.js';
import { MovieAnalytics } from '../../../services/producer.service';
import { ChartType, DateSelection, Metric, formatMetric, formatReportDate, reportBuckets, valueFor } from './analytics-report';

Chart.register(BarController, BarElement, CategoryScale, LineController, LineElement, LinearScale, PointElement, Tooltip);

@Component({
  selector: 'app-analytics-chart',
  template: '<div><canvas #canvas role="img" [attr.aria-label]="label()"></canvas></div>',
  styles: ':host { display:block; min-width:0; } div { position:relative; height:clamp(15rem, 35vw, 22rem); }',
})
export class AnalyticsChartComponent {
  readonly report = input.required<MovieAnalytics>();
  readonly dates = input.required<DateSelection>();
  readonly metric = input.required<Metric>();
  readonly label = input.required<string>();
  readonly locale = input.required<string>();
  readonly type = input<ChartType>('line');
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  constructor() {
    effect(onCleanup => {
      const canvas = this.canvas()?.nativeElement;
      if (!canvas || !this.browser) return;
      const report = this.report();
      const metric = this.metric();
      const locale = this.locale();
      const buckets = reportBuckets(report, this.dates());
      const label = this.label();
      const tokens = getComputedStyle(canvas);
      const gold = tokens.getPropertyValue('--ik-gold').trim();
      const muted = tokens.getPropertyValue('--ik-text-muted').trim();
      const format = (value: number) => formatMetric(value, metric, locale);
      const values = buckets.map(row => row.point ? valueFor(row.point, metric) : metric === 'watchTime' ? null : 0);
      const chart = new Chart(canvas, {
        type: this.type(),
        data: {
          labels: buckets.map(row => formatReportDate(row.date, locale, report.period === 'monthly')),
          datasets: [{
            label,
            data: values,
            backgroundColor: gold, borderColor: gold, borderWidth: 2,
            pointRadius: ({ dataIndex }) => buckets.length <= 60 ||
              (values[dataIndex - 1] == null && values[dataIndex + 1] == null) ? 3 : 0,
            pointHoverRadius: 5, spanGaps: false,
          }],
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation: false,
          plugins: { tooltip: { callbacks: { label: context => format(context.parsed.y ?? 0) } } },
          scales: {
            x: { ticks: { color: muted, maxTicksLimit: 8, maxRotation: 0 }, grid: { display: false } },
            y: {
              beginAtZero: true, grid: { color: 'rgba(255,255,255,.09)' },
              ticks: { color: muted, precision: metric === 'watchTime' ? undefined : 0,
                maxTicksLimit: 6, callback: value => format(Number(value)) },
            },
          },
        },
      });
      onCleanup(() => chart.destroy());
    });
  }
}
