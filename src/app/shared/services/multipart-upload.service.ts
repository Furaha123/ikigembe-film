import { Injectable, effect, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, timeout, TimeoutError } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { MultipartPart, MultipartUploadApi, MultipartUploadOptions } from '../models/upload.interface';
import { checkFullFilmDuration } from '../utils/full-film-duration';
import { apiErrorMessage } from '../utils/api-error';

export const MULTIPART_CHUNK_SIZE = 10 * 1024 * 1024; // 10 MB

/** Thrown when an upload is cancelled (user cancel, or the user logged out). Callers stay silent. */
export class UploadAbortedError extends Error {
  constructor() {
    super('Upload cancelled.');
    this.name = 'UploadAbortedError';
  }
}

/**
 * A failed upload the UI can explain:
 * - `session`: sign-part/complete returned 403 — the upload was started by another
 *   account/session (logout, account switch, or a pre-deploy key). Start again; never auto-retry.
 * - `storage`: storage returned a failed HTTP response.
 * - `network`: fetch could not read a response, including when CORS blocks it.
 * - `etag`: storage responded successfully without a readable ETag.
 * - `timeout`: a part PUT exceeded its deadline.
 */
export class UploadError extends Error {
  constructor(
    readonly kind: 'session' | 'storage' | 'etag' | 'network' | 'timeout',
    readonly status: number,
    readonly detail: string | null,
  ) {
    super(detail ?? `Upload failed (${kind}, ${status})`);
    this.name = 'UploadError';
  }
}

/**
 * Chunked upload straight to object storage: initiate → sign + PUT each part →
 * complete. On failure or cancellation the server-side upload is aborted
 * (best effort) so no orphaned parts are left behind. Uploads still running when
 * the user logs out are cancelled. Browser-only (uses fetch and File) — only call
 * it from user-triggered actions. The `file_key` is opaque: never parse or build it.
 */
@Injectable({ providedIn: 'root' })
export class MultipartUploadService {
  private readonly auth = inject(AuthService);
  private readonly active = new Set<AbortController>();

  constructor() {
    // An upload must not keep running for a user who is no longer logged in.
    effect(() => {
      if (!this.auth.isLoggedIn()) this.cancelAll();
    });
  }

  /** Cancel every in-flight upload (each rejects with UploadAbortedError). */
  cancelAll(): void {
    this.active.forEach(c => c.abort());
    this.active.clear();
  }

  async upload(file: File, api: MultipartUploadApi, options: MultipartUploadOptions = {}): Promise<string> {
    const { onProgress, signal: callerSignal, chunkSize = MULTIPART_CHUNK_SIZE } = options;

    // Our own controller, aborted by the caller's signal or by cancelAll() on logout.
    const controller = new AbortController();
    const signal = controller.signal;
    const forward = () => controller.abort();
    if (callerSignal?.aborted) controller.abort();
    callerSignal?.addEventListener('abort', forward, { once: true });
    this.active.add(controller);

    const throwIfAborted = () => { if (signal.aborted) throw new UploadAbortedError(); };

    try {
      throwIfAborted();
      if (api.fullFilm) await checkFullFilmDuration(file, signal);
      throwIfAborted();
      // initiate errors (e.g. 403 "Your producer account is not active.") pass through unchanged
      const { upload_id, file_key } = await firstValueFrom(api.initiate(file).pipe(timeout(30_000)));

      try {
        const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
        const parts: MultipartPart[] = [];

        for (let i = 0; i < totalChunks; i++) {
          throwIfAborted();
          const partNumber = i + 1;
          const chunk = file.slice(i * chunkSize, partNumber * chunkSize);

          const etag = await this.uploadPart(api, upload_id, file_key, partNumber, chunk, signal);
          parts.push({ PartNumber: partNumber, ETag: etag });
          onProgress?.(Math.round((partNumber / totalChunks) * 100));
        }

        throwIfAborted();
        for (let attempt = 0; ; attempt++) {
          try {
            await this.guard(firstValueFrom(api.complete(upload_id, file_key, parts).pipe(timeout(90_000))));
            break;
          } catch (error) {
            throwIfAborted();
            if (attempt === 2 || !this.retryable(error)) throw error;
            await this.waitToRetry(attempt, signal);
          }
        }
        return file_key;
      } catch (err) {
        firstValueFrom(api.abort(upload_id, file_key).pipe(timeout(15_000))).catch(() => { /* best effort */ });
        throw signal.aborted && !(err instanceof UploadAbortedError) ? new UploadAbortedError() : err;
      }
    } finally {
      this.active.delete(controller);
      callerSignal?.removeEventListener('abort', forward);
    }
  }

  private async sign(api: MultipartUploadApi, uploadId: string, fileKey: string, partNumber: number): Promise<string> {
    const { url } = await this.guard(firstValueFrom(api.signPart(uploadId, fileKey, partNumber).pipe(timeout(15_000))));
    return url;
  }

  private async uploadPart(api: MultipartUploadApi, uploadId: string, key: string, number: number, chunk: Blob, signal: AbortSignal): Promise<string> {
    let renewed = false;
    for (let attempt = 0; ; attempt++) {
      if (signal.aborted) throw new UploadAbortedError();
      try {
        const url = await this.sign(api, uploadId, key, number);
        if (signal.aborted) throw new UploadAbortedError();
        const response = await this.putPart(url, chunk, signal);
        if (response.status === 403 && !renewed && attempt < 2) {
          renewed = true;
          continue;
        }
        if (!response.ok) throw new UploadError('storage', response.status, `Part ${number} failed (${response.status})`);
        const etag = response.headers.get('ETag')?.trim();
        if (!etag || !etag.replaceAll('"', '').trim()) throw new UploadError('etag', response.status, null);
        return etag;
      } catch (error) {
        if (signal.aborted) throw new UploadAbortedError();
        if (attempt === 2 || !this.retryable(error)) throw error;
        await this.waitToRetry(attempt, signal);
      }
    }
  }

  private retryable(error: unknown): boolean {
    return error instanceof TimeoutError ||
      (error instanceof HttpErrorResponse && (error.status === 0 || error.status === 429 || error.status >= 500)) ||
      (error instanceof UploadError && (error.kind === 'timeout' || error.kind === 'network' ||
        error.status === 429 || error.status >= 500));
  }

  private async waitToRetry(attempt: number, signal: AbortSignal): Promise<void> {
    await new Promise<void>(resolve => {
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', finish);
        resolve();
      };
      const timer = setTimeout(finish, 250 * 2 ** attempt);
      signal.addEventListener('abort', finish, { once: true });
    });
    if (signal.aborted) throw new UploadAbortedError();
  }

  private async putPart(url: string, chunk: Blob, signal: AbortSignal): Promise<Response> {
    const part = new AbortController();
    const cancel = () => part.abort();
    signal.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, 90_000);
    try {
      return await fetch(url, { method: 'PUT', body: chunk, signal: part.signal });
    } catch {
      if (signal.aborted) throw new UploadAbortedError();
      throw new UploadError(part.signal.aborted ? 'timeout' : 'network', 0, null);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    }
  }

  /** A 403 from sign-part/complete means the upload doesn't belong to this account/session. */
  private async guard<T>(req: Promise<T>): Promise<T> {
    try {
      return await req;
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 403 && !err.error?.code) {
        throw new UploadError('session', 403, apiErrorMessage(err));
      }
      throw err;
    }
  }
}
