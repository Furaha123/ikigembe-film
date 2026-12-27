import { Component, input, linkedSignal, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { DateSelection, PRESETS, Preset, kigaliToday, presetDates, validDates } from './analytics-report';

@Component({
  selector: 'app-analytics-date-range',
  imports: [TranslatePipe],
  template: `
    <label>
      {{ 'producerReport.period' | translate }}
      <select [value]="custom() ? 'custom' : dates().preset" (change)="choose($event)">
        @for (preset of presets; track preset) {
          <option [value]="preset" [selected]="preset === (custom() ? 'custom' : dates().preset)">
            {{ 'producerReport.' + preset | translate }}
          </option>
        }
      </select>
    </label>
    @if (custom() || dates().preset === 'custom') {
      <form (submit)="apply($event)">
        <label>{{ 'producerReport.start' | translate }}
          <input type="date" [value]="start()" [max]="today()" (input)="edit($event, 'start')" required />
        </label>
        <label>{{ 'producerReport.end' | translate }}
          <input type="date" [value]="end()" [max]="today()" (input)="edit($event, 'end')" required />
        </label>
        <button type="submit">{{ 'producerReport.apply' | translate }}</button>
      </form>
    }
    @if (invalid()) { <p role="alert">{{ 'producerReport.invalid' | translate }}</p> }
  `,
  styles: `
    :host, form { display:flex; flex-wrap:wrap; align-items:end; gap:.75rem; min-width:0; }
    label { display:grid; gap:.25rem; min-width:0; color:var(--ik-text-muted); font-size:.875rem; }
    select, input, button { font:inherit; color:var(--ik-text); color-scheme:dark; background:var(--ik-bg);
      border:1px solid #555; border-radius:.45rem; padding:.55rem .65rem; min-height:2.5rem; max-width:100%; }
    :focus-visible { outline:2px solid var(--ik-focus, var(--ik-gold)); outline-offset:2px; }
    p { flex-basis:100%; margin:0; }
  `,
})
export class AnalyticsDateRangeComponent {
  readonly dates = input.required<DateSelection>();
  readonly applied = output<DateSelection>();
  readonly presets = PRESETS;
  readonly today = kigaliToday;
  readonly custom = linkedSignal(() => this.dates().preset === 'custom');
  readonly start = linkedSignal(() => {
    const range = this.dates();
    return 'start' in range ? range.start : range.end;
  });
  readonly end = linkedSignal(() => this.dates().end);
  readonly invalid = signal(false);

  choose(event: Event): void {
    const preset = (event.target as HTMLSelectElement).value as Preset;
    this.invalid.set(false);
    this.custom.set(preset === 'custom');
    if (preset !== 'custom') {
      this.applied.emit(presetDates(preset));
    }
  }

  edit(event: Event, field: 'start' | 'end'): void {
    this[field].set((event.target as HTMLInputElement).value);
    this.invalid.set(false);
  }

  apply(event: Event): void {
    event.preventDefault();
    const start = this.start();
    const end = this.end();
    this.invalid.set(!validDates(start, end));
    if (!this.invalid()) this.applied.emit({ preset: 'custom', start, end });
  }
}
