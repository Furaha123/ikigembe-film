import { checkFullFilmDuration, FullFilmDurationError } from './full-film-duration';

describe('full film browser metadata check', () => {
  let video: HTMLVideoElement;
  let signal: AbortSignal;

  beforeEach(() => {
    video = document.createElement('video');
    signal = new AbortController().signal;
    spyOn(document, 'createElement').and.returnValue(video);
    spyOn(video, 'load');
  });

  for (const [duration, allowed] of [[599.999, false], [600, true], [2100, true], [2100.001, false]] as const) {
    it(`checks the fractional boundary at ${duration} seconds`, async () => {
      spyOnProperty(video, 'duration').and.returnValue(duration);
      const check = checkFullFilmDuration(new File(['video'], 'film.mp4'), signal);
      video.dispatchEvent(new Event('loadedmetadata'));
      if (allowed) await expectAsync(check).toBeResolved();
      else await expectAsync(check).toBeRejectedWith(jasmine.any(FullFilmDurationError));
    });
  }

  it('allows authoritative verification when the browser cannot read metadata', async () => {
    const check = checkFullFilmDuration(new File(['video'], 'film.mkv'), signal);
    video.dispatchEvent(new Event('error'));
    await expectAsync(check).toBeResolved();
  });
});
