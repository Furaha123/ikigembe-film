import { MoviePosterComponent } from '../movie-poster/movie-poster.component';
import { DecimalPipe } from '@angular/common';
import { Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { IVideoContent } from '../../models/video-content.interface';

@Component({
  selector: 'app-movie-card',
  imports: [MoviePosterComponent, DecimalPipe, TranslatePipe],
  templateUrl: './movie-card.component.html',
  styleUrl: './movie-card.component.scss',
})
export class MovieCardComponent {
  private readonly router = inject(Router);
  readonly film = input.required<IVideoContent>();

  goToMovie(movie: IVideoContent): void {
    this.router.navigate(['/movie', movie.id]);
  }
}
