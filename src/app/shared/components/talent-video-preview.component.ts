import { Component, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { formatDuration } from '../utils/talent-video';

@Component({
  selector: 'app-talent-video-preview',
  imports: [TranslatePipe],
  host: { class: 'aspect-video' },
  template: `
    @if (thumbnail(); as poster) {
      @if (failedPoster() !== poster) {
        <img [src]="poster" alt="" loading="lazy" (error)="failedPoster.set(poster)" />
      }
    }
    @if (playable()) {
      <button type="button" class="play" (click)="play.emit()"
              [attr.aria-label]="('marketplace.common.preview' | translate) + ': ' + title()">
        <span>{{ 'marketplace.common.preview' | translate }}</span>
      </button>
    }
    @if (duration(); as seconds) {
      <span class="duration">{{ formatDuration(seconds).padStart(5, '0') }}</span>
    }
  `,
  styles: `
    :host {
      display: grid;
      position: relative;
      place-items: center;
      aspect-ratio: 16 / 9;
      background: #09090b;
    }

    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .play {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      border: 0;
      background: transparent;
      cursor: pointer;
    }

    .play span {
      display: inline-flex;
      align-items: center;
      gap: .5rem;
      padding: .625rem .875rem;
      border-radius: 999px;
      background: rgb(9 9 11 / 90%);
      color: #fafafa;
      font-weight: 600;
      transition: background-color .15s, color .15s;
    }

    .play span::before {
      content: '';
      border-block: .35rem solid transparent;
      border-inline-start: .55rem solid currentColor;
    }

    .play:hover span, .play:focus-visible span {
      background: #c3a250;
      color: #09090b;
    }

    .play:focus-visible {
      outline: 2px solid #c3a250;
      outline-offset: -3px;
    }

    .duration {
      position: absolute;
      inset-inline-end: .5rem;
      inset-block-end: .5rem;
      padding: .125rem .375rem;
      border-radius: .25rem;
      background: rgb(9 9 11 / 90%);
      color: #fafafa;
      font-size: .75rem;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
    }
  `,
})
export class TalentVideoPreviewComponent {
  readonly title = input.required<string>();
  readonly thumbnail = input<string | null>();
  readonly duration = input<number | null>();
  readonly playable = input(false);
  readonly play = output<void>();

  protected readonly failedPoster = signal<string | null>(null);
  protected readonly formatDuration = formatDuration;
}
