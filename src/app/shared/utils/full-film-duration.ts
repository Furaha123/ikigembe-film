export const FULL_FILM_MIN_SECONDS = 600;
export const FULL_FILM_MAX_SECONDS = 2100;

export class FullFilmDurationError extends Error {}

export function checkFullFilmDuration(file: File, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve();
    };
    const timer = setTimeout(finish, 3000);

    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const duration = video.duration;
      if (Number.isFinite(duration) && duration > 0 &&
          (duration < FULL_FILM_MIN_SECONDS || duration > FULL_FILM_MAX_SECONDS)) {
        reject(new FullFilmDurationError());
      }
      finish();
    };
    video.onerror = finish;
    signal.addEventListener('abort', finish, { once: true });
    video.src = url;
  });
}
