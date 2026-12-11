import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, map, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AnalyticsService } from './analytics.service';
import { Ad, AdPlacement } from '../../shared/models/cms.interface';

/**
 * Public ads. Tracking calls are fire-and-forget: failures (including 429)
 * are swallowed so they can never block rendering or navigation.
 */
@Injectable({ providedIn: 'root' })
export class AdsService {
  private readonly http = inject(HttpClient);
  private readonly analytics = inject(AnalyticsService);
  private readonly base = `${environment.apiUrl}/ads`;

  private playing?: HTMLVideoElement;

  activateVideo(video: HTMLVideoElement): void {
    if (this.playing !== video) this.playing?.pause();
    this.playing = video;
  }

  releaseVideo(video: HTMLVideoElement): void {
    if (this.playing === video) this.playing = undefined;
  }

  /** Live ads for a placement; an error yields an empty list. */
  list(placement: AdPlacement, preview = false): Observable<Ad[]> {
    const visitor = preview ? undefined : this.analytics.context('/')?.visitor;
    const params = new HttpParams().set('placement', placement);
    const url = preview ? `${environment.apiUrl}/admin/dashboard/cms/ads/` : `${this.base}/`;
    return this.http.get<Ad[]>(url, {
      params: preview ? params.set('preview', '1') : params,
      headers: visitor ? { 'X-Ad-Visitor': visitor } : {},
    }).pipe(
      map(list => Array.isArray(list) ? list : []),
      catchError(() => of([])),
    );
  }

  trackImpression(id: number, deliveryToken?: string): void {
    this.track(id, 'impression', deliveryToken);
  }

  trackClick(id: number, deliveryToken?: string): void {
    this.track(id, 'click', deliveryToken);
  }

  trackVideo(ad: Ad, event: 'video_start' | 'video_complete'): void {
    this.track(ad.id, event, ad.delivery_token);
  }

  private track(id: number, event: string, deliveryToken?: string): void {
    const visitor = this.analytics.context('/')?.visitor;
    if (!visitor || !deliveryToken) return;
    this.http.post(`${this.base}/${id}/${event}/`, {
      visitor, delivery_token: deliveryToken,
    }).subscribe({ error: () => { /* Tracking must not interrupt the page. */ } });
  }
}
