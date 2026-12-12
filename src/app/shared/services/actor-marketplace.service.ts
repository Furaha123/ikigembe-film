import { EnvironmentInjector, Injectable, createEnvironmentInjector, inject } from '@angular/core';
import { HttpBackend, HttpClient, HttpEvent, HttpParams, HttpXhrBackend, provideHttpClient, withInterceptors } from '@angular/common/http';
import { authInterceptor } from '../../core/interceptors/auth.interceptor';
import { Observable, finalize } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  ActorProfile, ActorProfilePayload, ActorVideo, ActorVideoCreatePayload, ApplyPayload,
  CastingApplication, CastingAvailabilityFilter, CastingCall, CastingCallPage, MembershipStatus, ServicePurchaseAccepted, ServiceQuote,
} from '../models/marketplace.interface';
import { MultipartUploadApi } from '../models/upload.interface';
import { MarketplaceAccessService } from '../../core/access/marketplace-access.service';

const BASE = `${environment.apiUrl}/marketplace`;

/**
 * Actor side of the marketplace (Viewer accounts with an actor profile).
 * Every call goes through the access map: a request the account may not make
 * fails with MarketplaceAccessError without being sent.
 */
@Injectable({ providedIn: 'root' })
export class ActorMarketplaceService {
  private readonly http = inject(HttpClient);
  private readonly access = inject(MarketplaceAccessService);
  private readonly injector = inject(EnvironmentInjector);

  // ── Yearly actor membership (uploads, directory listing and applying need it) ──

  getMembershipQuote(): Observable<ServiceQuote> {
    return this.access.request('actor-membership', () => this.http.get<ServiceQuote>(`${BASE}/pricing/actor_membership/`));
  }

  getMembership(): Observable<MembershipStatus> {
    return this.access.request('actor-membership', () => this.http.get<MembershipStatus>(`${BASE}/membership/`));
  }

  /** Buying while a membership is active adds a year after it; 409 while a payment is pending. */
  purchaseMembership(phoneNumber: string | null): Observable<ServicePurchaseAccepted> {
    return this.access.request('actor-membership', () => this.http.post<ServicePurchaseAccepted>(
      `${BASE}/membership/purchase/`, phoneNumber ? { plan: 'actor', phone_number: phoneNumber } : { plan: 'actor' }));
  }

  /** 404 when the viewer has no actor profile yet. */
  getProfile(): Observable<ActorProfile> {
    return this.access.request('actor-profile', () => this.http.get<ActorProfile>(`${BASE}/profile/`));
  }

  /** Create (201) or update (200). date_of_birth is required on create. */
  saveProfile(payload: ActorProfilePayload): Observable<ActorProfile> {
    return this.access.request('actor-profile', () => this.http.put<ActorProfile>(`${BASE}/profile/`, payload));
  }

  saveProfilePhoto(payload: ActorProfilePayload, photo: Blob): Observable<HttpEvent<ActorProfile>> {
    const body = new FormData();
    body.append('profile', JSON.stringify(payload));
    body.append('photo', photo, 'profile.jpg');
    // The app uses fetch by default. This browser-only upload needs XHR progress events.
    const upload = createEnvironmentInjector([
      provideHttpClient(withInterceptors([authInterceptor])),
      { provide: HttpBackend, useExisting: HttpXhrBackend },
    ], this.injector);
    return this.access.request('actor-profile', () => upload.get(HttpClient).put<ActorProfile>(
      `${BASE}/profile/`, body, { observe: 'events', reportProgress: true },
    )).pipe(finalize(() => upload.destroy()));
  }

  getMyVideos(): Observable<ActorVideo[]> {
    return this.access.request('talent-videos', () => this.http.get<ActorVideo[]>(`${BASE}/actor-videos/`));
  }

  /** New talent video slot, no fee (201). 403 `membership_required` without an active membership, 400 no profile. */
  createVideo(payload: ActorVideoCreatePayload): Observable<ActorVideo> {
    return this.access.request('talent-videos', () => this.http.post<ActorVideo>(`${BASE}/actor-videos/`, payload));
  }

  /** Takes the video out of the directory (status removed). 409 while processing. */
  deleteVideo(id: number): Observable<void> {
    return this.access.request('talent-videos', () => this.http.delete<void>(`${BASE}/actor-videos/${id}/`));
  }

  /** Multipart endpoints for one video slot (403 `membership_required`, 409 slot already holds an upload). */
  videoUploadApi(videoId: number): MultipartUploadApi {
    const url = `${BASE}/actor-videos/${videoId}/upload`;
    const post = <T>(step: string, body: object) =>
      this.access.request('talent-videos', () => this.http.post<T>(`${url}/${step}/`, body));
    return {
      initiate: (file) => post<{ upload_id: string; file_key: string }>(
        // file_size lets the API refuse an oversize file before any bytes are sent.
        'initiate', { file_name: file.name, file_type: file.type, file_size: file.size }),
      signPart: (uploadId, fileKey, partNumber) => post<{ url: string }>(
        'sign-part', { upload_id: uploadId, file_key: fileKey, part_number: partNumber }),
      complete: (uploadId, fileKey, parts) => post<ActorVideo>(
        'complete', { upload_id: uploadId, file_key: fileKey, parts }),
      abort: (uploadId, fileKey) => post<{ status: string }>(
        'abort', { upload_id: uploadId, file_key: fileKey }),
    };
  }

  getCastingCalls(
    page = 1, search?: string, gender?: string, location?: string, producer?: string, status?: CastingAvailabilityFilter,
  ): Observable<CastingCallPage> {
    let params = new HttpParams().set('page', page);
    if (search?.trim())    params = params.set('search', search.trim());
    if (gender?.trim())    params = params.set('gender', gender.trim());
    if (location?.trim())  params = params.set('location', location.trim());
    if (producer?.trim()) params = params.set('producer', producer.trim());
    if (status)           params = params.set('status', status);
    return this.access.request('casting-calls', () => this.http.get<CastingCallPage>(`${BASE}/casting-calls/`, { params }));
  }

  getCastingCall(id: number): Observable<CastingCall> {
    return this.access.request('casting-calls', () => this.http.get<CastingCall>(`${BASE}/casting-calls/${id}/`));
  }

  /** 400 no profile / invalid videos, 404 closed, 409 already applied. */
  apply(callId: number, payload: ApplyPayload): Observable<CastingApplication> {
    return this.access.request('apply-casting', () => this.http.post<CastingApplication>(`${BASE}/casting-calls/${callId}/apply/`, payload));
  }

  getMyApplications(): Observable<CastingApplication[]> {
    return this.access.request('my-applications', () => this.http.get<CastingApplication[]>(`${BASE}/applications/mine/`));
  }
}
