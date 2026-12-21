import { Component, input } from '@angular/core';

@Component({
  selector: 'app-movie-poster',
  template: `
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z"/>
    </svg>
    @if (src(); as url) {
      <img #poster [src]="url" alt="" loading="lazy" decoding="async"
        (error)="poster.hidden = true" (load)="poster.hidden = false" />
    }
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      background: var(--movie-poster-background, linear-gradient(135deg, #1a1a20, #111116));
    }

    svg {
      width: var(--movie-poster-icon-size, 36px);
      height: var(--movie-poster-icon-size, 36px);
      color: var(--movie-poster-icon-color, #333);
    }

    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center;
      transform: var(--movie-poster-transform, none);
      transition: var(--movie-poster-transition, none);
    }
  `,
})
export class MoviePosterComponent {
  readonly src = input<string | null>();
}
