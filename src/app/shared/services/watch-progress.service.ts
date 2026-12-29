import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { PlaybackProgress, WatchProgressPayload } from '../models/movie-api.interface';
import { MovieService } from './movie.service';

/** Ignore sub-5 s positions (accidental opens) unless playback ended. */
const MIN_REPORT_SECONDS = 5;

/**
 * Posts watch progress. It is load-bearing: the server marks a view used at
 * >= 90 %, so reports are sent on an interval, on pause, on end, when the player
 * closes and when the page is hidden/closed. Failures are ignored — progress
 * must never interrupt playback.
 */
@Injectable({ providedIn: 'root' })
export class WatchProgressService {
  private readonly movies = inject(MovieService);
  private readonly auth = inject(AuthService);
  private readonly analytics = inject(AnalyticsService);
  private readonly platformId = inject(PLATFORM_ID);
  private lastAcknowledged?: string;
  private latestReport?: string;
  private readonly pending = new Map<string, Promise<void>>();

  /** Resolves (never rejects) once the report has been sent or skipped. */
  report(movieId: number, p: PlaybackProgress): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return Promise.resolve();
    const payload = this.toPayload(p);
    if (!payload) return Promise.resolve();
    if (p.watchSession) {
      payload.playback_sample = true;
      const analytics = this.analytics.context(`/movie/${movieId}`);
      if (analytics) {
        payload.analytics = analytics;
        payload.playback_reason = p.reason;
      }
    }
    const snapshot = p.watchSession ? JSON.stringify([movieId, payload]) : undefined;
    if (snapshot && snapshot === this.lastAcknowledged && snapshot === this.latestReport) return Promise.resolve();
    this.latestReport = snapshot;

    const unloading = p.reason === 'unload';
    const key = snapshot && (unloading ? `unload:${snapshot}` : snapshot);
    const existing = key && this.pending.get(key);
    if (existing) return existing;
    const acknowledge = () => {
      if (this.latestReport === snapshot) this.lastAcknowledged = snapshot;
    };
    const request = unloading ? this.sendOnUnload(movieId, payload, acknowledge) : new Promise<void>(resolve => {
      this.movies.saveProgress(movieId, payload).subscribe({
        complete: () => {
          acknowledge();
          resolve();
        },
        error: () => resolve(), // best effort
      });
    });
    if (!key) return request;
    const tracked = request.finally(() => this.pending.delete(key));
    this.pending.set(key, tracked);
    return tracked;
  }

  private toPayload(p: PlaybackProgress): WatchProgressPayload | null {
    if (!Number.isFinite(p.duration) || p.duration <= 0) return null;
    const duration = Math.floor(p.duration);
    const position = p.reason === 'ended' ? duration : Math.floor(Math.min(Math.max(p.position, 0), duration));
    if (position < MIN_REPORT_SECONDS && p.reason !== 'ended' && !p.watchSession) return null;
    const payload: WatchProgressPayload = { progress_seconds: position, duration_seconds: duration };
    if (p.watchSession) {
      payload.watch_session_id = p.watchSession.id;
      payload.watched_seconds = p.watchSession.seconds;
    }
    return payload;
  }

  /** HttpClient requests are cancelled on unload; a keepalive fetch survives it. */
  private async sendOnUnload(movieId: number, payload: WatchProgressPayload, acknowledge: () => void): Promise<void> {
    const token = this.auth.getAccessToken();
    if (!token) return;
    try {
      const response = await fetch(this.movies.progressUrl(movieId), {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      if (response.ok) acknowledge();
    } catch { /* best effort */ }
  }
}
