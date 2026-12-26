import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, defer, finalize, firstValueFrom, map, of, shareReplay, tap, timeout } from 'rxjs';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AnalyticsService } from './analytics.service';
import { Ad, AdPlacement } from '../../shared/models/cms.interface';
import { AuthService } from './auth.service';

export function isPrimaryBanner(placement: AdPlacement): boolean {
  return placement === 'home_banner' || placement === 'browse_inline';
}

export function selectBanner(ads: readonly Ad[], previous?: number): Ad | undefined {
  const eligible = ads.filter(ad => ad.creative_url?.trim() && (!ad.ends_at || Date.parse(ad.ends_at) > Date.now()));
  const highest = Math.max(...eligible.map(ad => ad.priority ?? 0));
  const peers = eligible.filter(ad => (ad.priority ?? 0) === highest).sort((a, b) => a.id - b.id);
  return peers.find(ad => previous !== undefined && ad.id > previous) ?? peers[0];
}

/**
 * Public ads. Tracking calls are fire-and-forget: failures (including 429)
 * are swallowed so they can never block rendering or navigation.
 */
@Injectable({ providedIn: 'root' })
export class AdsService {
  private readonly http = inject(HttpClient);
  private readonly analytics = inject(AnalyticsService);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly base = `${environment.apiUrl}/ads`;

  private playing?: HTMLVideoElement;
  private readonly pending = new Map<string, Observable<Ad[]>>();
  private readonly cursors = new Map<string, number>();
  private readonly starting = new Map<string, Promise<boolean>>();

  activateVideo(video: HTMLVideoElement): void {
    if (this.playing !== video) this.playing?.pause();
    this.playing = video;
  }

  releaseVideo(video: HTMLVideoElement): void {
    if (this.playing === video) this.playing = undefined;
  }

  /** Live ads for a placement; an error yields an empty list. */
  list(placement: AdPlacement, preview = false): Observable<Ad[]> {
    return defer(() => {
      const visitor = preview ? undefined : this.analytics.context('/')?.visitor;
      const session = this.auth.sessionVersion();
      const key = JSON.stringify([this.router.getCurrentNavigation()?.id ?? this.router.lastSuccessfulNavigation?.id,
        placement, preview, visitor, session]);
      const pending = this.pending.get(key);
      if (pending) return pending;
      const params = new HttpParams().set('placement', placement);
      const url = preview ? `${environment.apiUrl}/admin/dashboard/cms/ads/` : `${this.base}/`;
      const clearPending = () => {
        if (this.pending.get(key) === request) this.pending.delete(key);
      };
      const request = this.http.get<Ad[]>(url, {
        params: preview ? params.set('preview', '1') : params,
        headers: visitor ? { 'X-Ad-Visitor': visitor } : {},
        transferCache: false,
      }).pipe(
        map(list => {
          if (!Array.isArray(list) || this.auth.sessionVersion() !== session ||
              (!preview && this.analytics.context('/')?.visitor !== visitor)) return [];
          if (preview || !isPrimaryBanner(placement)) return list;
          let previous = this.cursors.get(placement);
          const storageKey = `ikigembe-ad-rotation:${placement}`;
          try { previous = Number(sessionStorage.getItem(storageKey)) || previous; } catch { /* Storage unavailable. */ }
          const selected = selectBanner(list, previous);
          if (!selected) return [];
          this.cursors.set(placement, selected.id);
          try { sessionStorage.setItem(storageKey, String(selected.id)); } catch { /* In-memory cursor remains available. */ }
          return [selected];
        }),
        catchError(() => of([])),
        tap(clearPending),
        finalize(clearPending),
        shareReplay({ bufferSize: 1, refCount: true }),
      );
      this.pending.set(key, request);
      return request;
    });
  }

  trackImpression(id: number, deliveryToken?: string): void {
    this.track(id, 'impression', deliveryToken);
  }

  trackClick(id: number, deliveryToken?: string): void {
    this.track(id, 'click', deliveryToken);
  }

  trackVideo(ad: Ad, event: 'video_start' | 'video_complete'): void {
    const token = ad.delivery_token;
    if (!token) return;
    const pending = this.starting.get(token);
    if (event === 'video_complete') {
      if (pending) {
        const session = this.auth.sessionVersion();
        void pending.then(started => {
          if (started && this.auth.sessionVersion() === session) this.track(ad.id, event, token);
        });
      } else this.track(ad.id, event, token);
      return;
    }
    if (pending) return;
    const start = this.trackingRequest(ad.id, event, token);
    if (start) {
      const result = firstValueFrom(start.pipe(timeout(8000))).then(() => true, () => false)
        .finally(() => this.starting.delete(token));
      this.starting.set(token, result);
    }
  }

  private track(id: number, event: string, deliveryToken?: string): void {
    this.trackingRequest(id, event, deliveryToken)?.subscribe({ error: () => { /* Tracking cannot interrupt the page. */ } });
  }

  private trackingRequest(id: number, event: string, deliveryToken?: string): Observable<unknown> | undefined {
    const visitor = this.analytics.context('/')?.visitor;
    if (!visitor || !deliveryToken) return;
    return this.http.post(`${this.base}/${id}/${event}/`, {
      visitor, delivery_token: deliveryToken,
    });
  }
}
