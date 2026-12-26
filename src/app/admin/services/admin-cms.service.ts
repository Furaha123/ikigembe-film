import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEventType } from '@angular/common/http';
import { Observable, filter, map, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AdminAd, AdminAdPayload, AdPerformance, AdminCmsPage, AdminCmsPagePayload } from '../../shared/models/cms.interface';

const BASE = `${environment.apiUrl}/admin/dashboard/cms`;

/** Admin CRUD for CMS pages and ad campaigns. */
@Injectable({ providedIn: 'root' })
export class AdminCmsService {
  private readonly http = inject(HttpClient);

  // ── Pages ─────────────────────────────────────────────
  listPages(): Observable<AdminCmsPage[]> {
    return this.http.get<AdminCmsPage[]>(`${BASE}/pages/`);
  }

  getPage(id: number): Observable<AdminCmsPage> {
    return this.http.get<AdminCmsPage>(`${BASE}/pages/${id}/`);
  }

  /** 400 `{ slug: [...] }` when the slug is taken or invalid. */
  createPage(payload: AdminCmsPagePayload): Observable<AdminCmsPage> {
    return this.http.post<AdminCmsPage>(`${BASE}/pages/`, payload);
  }

  updatePage(id: number, payload: Partial<AdminCmsPagePayload>): Observable<AdminCmsPage> {
    return this.http.patch<AdminCmsPage>(`${BASE}/pages/${id}/`, payload);
  }

  deletePage(id: number): Observable<void> {
    return this.http.delete<void>(`${BASE}/pages/${id}/`);
  }

  // ── Ads (multipart for create/update) ─────────────────
  listAds(): Observable<AdminAd[]> {
    return this.http.get<AdminAd[]>(`${BASE}/ads/`);
  }

  adPerformance(start: string, end: string, placement = ''): Observable<AdPerformance[]> {
    return this.http.get<AdPerformance[]>(`${BASE}/ads/performance/`, { params: { start, end, placement } });
  }

  exportAdPerformance(start: string, end: string, placement = ''): Observable<Blob> {
    return this.http.get(`${BASE}/ads/performance/`, { params: { start, end, placement, export: 'csv' }, responseType: 'blob' });
  }

  createAd(payload: AdminAdPayload, progress?: (percent: number) => void): Observable<AdminAd> {
    return this.saveAd('POST', `${BASE}/ads/`, payload, progress);
  }

  updateAd(id: number, payload: AdminAdPayload, progress?: (percent: number) => void): Observable<AdminAd> {
    return this.saveAd('PATCH', `${BASE}/ads/${id}/`, payload, progress);
  }

  private saveAd(method: 'POST' | 'PATCH', url: string, payload: AdminAdPayload,
                 progress?: (percent: number) => void): Observable<AdminAd> {
    return this.http.request<AdminAd>(method, url, {
      body: toAdFormData(payload), observe: 'events', reportProgress: !!progress,
    }).pipe(
      tap(event => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          progress?.(Math.round(event.loaded * 100 / event.total));
        }
      }),
      filter(event => event.type === HttpEventType.Response),
      map(response => response.body!),
    );
  }

  setAdActive(id: number, is_active: boolean): Observable<AdminAd> {
    return this.http.patch<AdminAd>(`${BASE}/ads/${id}/`, { is_active });
  }

  deleteAd(id: number): Observable<void> {
    return this.http.delete<void>(`${BASE}/ads/${id}/`);
  }
}

/** multipart/form-data body; the creative is only sent when a new file was chosen. */
export function toAdFormData(p: AdminAdPayload): FormData {
  const fd = new FormData();
  fd.append('name', p.name);
  fd.append('target_url', p.target_url);
  fd.append('placement', p.placement);
  fd.append('starts_at', p.starts_at);
  fd.append('ends_at', p.ends_at);
  fd.append('is_active', String(p.is_active));
  fd.append('priority', String(p.priority));
  for (const key of ['advertiser_name', 'creative_type', 'headline', 'description', 'cta_label',
    'display_duration', 'frequency_limit', 'is_draft'] as const) {
    if (p[key] !== undefined) fd.append(key, String(p[key]));
  }
  p.placements?.forEach((placement, index) => fd.append(`placements[${index}]`, placement));
  if (p.creative) fd.append('creative', p.creative, p.creative.name);
  if (p.poster) fd.append('poster', p.poster, p.poster.name);
  if (p.mobile_creative) fd.append('mobile_creative', p.mobile_creative, p.mobile_creative.name);
  return fd;
}
