import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { EMPTY, Observable, expand, filter, map, take } from 'rxjs';
import { environment } from '../../../environments/environment';
import { MovieUploadField, MultipartUploadApi } from '../../shared/models/upload.interface';
import { MovieUploadService } from '../../shared/services/movie-upload.service';
import { LifecycleStatus } from '../../shared/utils/film-status';

export type AnalyticsRange = '7d' | '28d' | '90d' | '365d' | 'lifetime';
export type AnalyticsPeriod = 'daily' | 'weekly' | 'monthly';

export interface MovieAnalyticsPoint {
  period_start: string;
  bucket_date?: string;
  watch_time_seconds?: number | null;
  views: number;
  watch_time_hours: number;
  gross_revenue: number;
  net_earnings: number;
  purchases: number;
}

export interface MovieAnalytics {
  report?: { start_date: string | null; end_date: string; timezone: 'Africa/Kigali'; undated_watch_seconds: number | null };
  movie_id: number;
  period: AnalyticsPeriod;
  trend: MovieAnalyticsPoint[];
  totals: Omit<MovieAnalyticsPoint, 'period_start'>;
  views: number;
  total_buyers: number;
  gross_revenue: number;
  producer_earnings: number;
  watch_stats: { total_watchers: number; completed_count: number; completion_rate: number; avg_progress_percent: number };
}

const BASE = environment.apiUrl;

export interface ProducerWallet {
  gross_revenue: number;
  platform_commission: number;
  total_earnings: number;
  wallet_balance: number;
  /** Demo mode: simulated sales included in the amounts (no money moved). */
  simulated_gross_revenue?: number;
  pending_withdrawals: number;
  total_withdrawn: number;
  producer_share_percentage: number;
}

export interface ProducerMovie {
  id: number;
  title: string;
  overview: string | null;
  copyright_notice?: string;
  thumbnail_url: string | null;
  price: number;
  views: number;
  rating: number;
  release_date: string;
  duration_minutes: number | null;
  is_active: boolean;
  has_free_preview: boolean;
  hls_status: 'not_started' | 'processing' | 'ready' | 'failed';
  approval_status: 'draft' | 'pending_review' | 'approved' | 'rejected' | 'approved_pending_contract' | 'changes_requested';
  /** Server-derived: draft, in review, …, scheduled, published, unpublished (`shared/utils/film-status.ts`). */
  lifecycle_status?: LifecycleStatus;
  /** UTC; shown in Kigali time. */
  release_at?: string | null;
  rejection_reason: string | null;
  changes_requested_note: string | null;
  created_at: string;
  genres: string[];
  /** direct = edit and resubmit; locked = under review; request = approved, changes need an admin. */
  edit_mode?: 'direct' | 'locked' | 'request';
  /** Kinds of change requests waiting for an admin ('edit' | 'unpublish'). */
  pending_change_requests?: FilmChangeKind[];
}

export type FilmChangeKind = 'edit' | 'unpublish';

export interface FilmChangeRequest {
  id: number;
  movie_id: number;
  movie_title: string;
  kind: FilmChangeKind;
  changes: Partial<Record<'title' | 'overview' | 'genres' | 'copyright_notice' | 'cast' | 'release_date', unknown>>;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  producer: string;
}

export type { MovieUploadField } from '../../shared/models/upload.interface';

/** POST /producer/films/<id>/resubmit/ — at least one key required. */
export interface FilmResubmitPayload {
  video_key?: string;
  copyright_document_key?: string;
}

export interface ProducerMovieDetail {
  id: number;
  lifecycle_status?: LifecycleStatus;
  release_at?: string | null;
  title: string;
  overview: string;
  copyright_notice?: string;
  thumbnail_url: string | null;
  backdrop_url: string | null;
  trailer_url: string | null;
  trailer_duration_seconds: number | null;
  video_url: string | null;
  hls_url: string | null;
  hls_status: 'not_started' | 'processing' | 'ready' | 'failed';
  subtitles: string | null;
  price: number;
  views: number;
  rating: number;
  release_date: string;
  duration_minutes: number | null;
  has_free_preview: boolean;
  is_active: boolean;
  cast: string | null;
  genres: string | null;
  producer: string | null;
  created_at: string;
  updated_at: string;
  approval_status: 'pending_review' | 'approved' | 'rejected' | 'approved_pending_contract' | 'changes_requested';
  changes_requested_note: string | null;
  rejection_reason: string | null;
}

export interface ProducerWithdrawal {
  id: number;
  amount: number;
  status: string;
  payment_method: string | null;
  bank_name: string | null;
  account_number: string | null;
  account_holder_name: string | null;
  momo_number: string | null;
  momo_provider: string | null;
  created_at: string;
  processed_at: string | null;
}

export interface ProducerWithdrawalPage {
  page: number;
  total_results: number;
  total_pages: number;
  results: ProducerWithdrawal[];
}

// ── Monthly payouts (GET /producer/payouts/) ───────────
// Monthly payout records remain available alongside producer initiated withdrawals.
// (the API answers 410 `monthly_payouts`), older ones stay listed as history.

export type PayoutMethod = 'mobile_money' | 'bank';

/** Where the producer is paid. Bank accounts outside Rwanda need a SWIFT/BIC code. */
export interface PayoutAccount {
  method: PayoutMethod;
  account_holder_name: string;
  /** ISO 3166-1 alpha-2, e.g. RW. */
  country: string;
  mobile_number: string;
  mobile_network: string;
  bank_name: string;
  /** Account number or IBAN. */
  account_number: string;
  swift_code: string;
  updated_at?: string;
}

export type PayoutStatus = 'pending' | 'processing' | 'paid' | 'failed';

export interface ProducerPayout {
  id: number;
  /** The month whose close prepared it. */
  period: string;
  /** Every month it settles (earlier ones were carried over). */
  months: string[];
  earned: number;
  /** Already paid through older withdrawals. */
  withdrawal_offset: number;
  amount: number;
  status: PayoutStatus;
  provider: string | null;
  reference: string | null;
  failure_reason: string | null;
  sent_at: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface PayoutSchedule {
  /** Day of the month on which the previous month is closed and paid. */
  day: number;
  minimum: number;
  next_date: string;
}

export interface ProducerPayouts {
  schedule: PayoutSchedule;
  account: PayoutAccount | null;
  /** Closed months not in a payout yet (below the minimum, or on hold). */
  carried_over: number;
  results: ProducerPayout[];
}

// ── Report interfaces ──────────────────────────────────

// ── Transactions ───────────────────────────────────────

export interface ProducerNotification {
  id: number;
  type:
    | 'account_approved'
    | 'account_rejected'
    | 'film_approved'
    | 'film_rejected'
    | 'film_changes_requested'
    | 'document_reminder'
    | 'contract_required'
    | 'contract_expiring'
    | 'contract_expired'
    | 'contract_terminated'
    | 'contract_deadline_missed';
  message: string;
  read: boolean;
  created_at: string;
}

// ── Dashboard-specific interfaces ─────────────────────
export interface DashboardMovie {
  id: number;
  title: string;
  views: number;
  purchases: number;
  total_gross_revenue: number;
  producer_share: number;
  monthly_views: number[];  // last 6 months, oldest → newest
}

export interface DashboardTransaction {
  id: number;
  movie_title: string;
  buyer_name: string;
  gross_amount: number;
  producer_earnings: number;
  status: 'Completed' | 'Pending';
  date: string;  // YYYY-MM-DD
}

export interface DashboardTransactionResponse {
  page: number;
  total_results: number;
  total_pages: number;
  results: DashboardTransaction[];
}

export interface AnalyticsTrendPoint {
  label: string;
  views: number;
  earnings: number;
  watch_time_hours: number;
}

export interface AnalyticsResponse {
  trend: AnalyticsTrendPoint[];
  totals: {
    views: number;
    earnings: number;
    watch_time_hours: number;
    views_growth_pct: number;
  watch_time_growth_pct: number | null;
  };
}

@Injectable({ providedIn: 'root' })
export class ProducerService {
  private readonly http = inject(HttpClient);
  private readonly movieUpload = inject(MovieUploadService);

  getWallet(): Observable<ProducerWallet> {
    return this.http.get<ProducerWallet>(`${BASE}/producer/dashboard/wallet/`);
  }

  getMovies(): Observable<ProducerMovie[]> {
    return this.http.get<{ results: ProducerMovie[]; total_results: number }>(
      `${BASE}/producer/films/`
    ).pipe(map(resp => resp.results));
  }

  getDashboardMovies(): Observable<DashboardMovie[]> {
    return this.http.get<DashboardMovie[] | { results: DashboardMovie[] }>(
      `${BASE}/producer/dashboard/movies/`
    ).pipe(
      map(resp => Array.isArray(resp) ? resp : (resp.results ?? []))
    );
  }

  getAnalytics(range: string, startDate?: string, endDate?: string): Observable<AnalyticsResponse> {
    let url = `${BASE}/producer/dashboard/analytics/?range=${range}`;
    if (startDate) url += `&start_date=${startDate}`;
    if (endDate)   url += `&end_date=${endDate}`;
    return this.http.get<AnalyticsResponse>(url);
  }

  getMovieDetail(id: number): Observable<ProducerMovieDetail> {
    return this.http.get<ProducerMovieDetail>(`${BASE}/producer/dashboard/movies/${id}/`);
  }

  /** Real per-film trend, totals and watch engagement (GET …/movies/<id>/analytics/). */
  getMovieAnalytics(id: number, range: AnalyticsRange | 'dates', period: AnalyticsPeriod,
    dates?: { start?: string; end: string }): Observable<MovieAnalytics> {
    const params: Record<string, string> = { range, period };
    if (dates) {
      params['report'] = 'kigali';
      params['end_date'] = dates.end;
      if (dates.start) params['start_date'] = dates.start;
    }
    return this.http.get<MovieAnalytics>(`${BASE}/producer/dashboard/movies/${id}/analytics/`, { params });
  }

  withdraw(amount: number, requestId: string): Observable<ProducerWithdrawal> {
    return this.http.post<ProducerWithdrawal>(`${BASE}/producer/dashboard/withdrawals/`, {
      amount, request_id: requestId,
    });
  }

  getWithdrawals(page = 1): Observable<ProducerWithdrawalPage> {
    return this.http.get<ProducerWithdrawalPage>(
      `${BASE}/producer/dashboard/withdrawals/?page=${page}`
    );
  }

  /** Read-only status lookup by ID, including older pages; never initiates another transfer. */
  getWithdrawal(id: number): Observable<ProducerWithdrawal | null> {
    const contains = (page: ProducerWithdrawalPage) => page.results.some(row => row.id === id);
    return this.getWithdrawals().pipe(
      expand(page => !contains(page) && page.page < page.total_pages ? this.getWithdrawals(page.page + 1) : EMPTY),
      filter(page => contains(page) || page.page >= page.total_pages),
      take(1),
      map(page => page.results.find(row => row.id === id) ?? null),
    );
  }

  getPayouts(): Observable<ProducerPayouts> {
    return this.http.get<ProducerPayouts>(`${BASE}/producer/payouts/`);
  }

  savePayoutAccount(account: PayoutAccount): Observable<PayoutAccount> {
    return this.http.put<PayoutAccount>(`${BASE}/producer/payouts/account/`, account);
  }

  getTransactions(page = 1): Observable<DashboardTransactionResponse> {
    return this.http.get<DashboardTransactionResponse>(
      `${BASE}/producer/dashboard/transactions/?page=${page}`
    );
  }

  submitMovie(formData: FormData): Observable<unknown> {
    return this.http.post(`${BASE}/movies/create/`, formData);
  }

  /** Movie-file multipart endpoints for MultipartUploadService, bound to one `field_name`. */
  movieUploadApi(fieldName: MovieUploadField): MultipartUploadApi {
    return this.movieUpload.api(fieldName);
  }

  updateFilm(id: number, payload: Partial<Pick<ProducerMovie, 'title' | 'overview' | 'genres' | 'copyright_notice'>>): Observable<ProducerMovie> {
    return this.http.patch<ProducerMovie>(`${BASE}/producer/films/${id}/`, payload);
  }

  /** Approved films: propose metadata changes or ask to unpublish; an admin applies or rejects it. */
  requestFilmChange(id: number, body: { kind: FilmChangeKind; changes?: Record<string, unknown>; reason?: string }): Observable<FilmChangeRequest> {
    return this.http.post<FilmChangeRequest>(`${BASE}/producer/films/${id}/change-requests/`, body);
  }

  /** Edit metadata/video/trailer of a changes_requested film (multipart PATCH). */
  resubmitFilm(id: number, formData: FormData): Observable<ProducerMovieDetail> {
    return this.http.patch<ProducerMovieDetail>(`${BASE}/movies/${id}/resubmit/`, formData);
  }

  /**
   * Replace the video and/or copyright document of a changes_requested film with
   * keys from the multipart flow. Errors: 400 no key / copyright key not uploaded
   * with field_name=copyright_document, 404 not found, 409 wrong status.
   */
  resubmitFilmFiles(id: number, payload: FilmResubmitPayload): Observable<ProducerMovieDetail> {
    return this.http.post<ProducerMovieDetail>(`${BASE}/producer/films/${id}/resubmit/`, payload);
  }

  getNotifications(): Observable<ProducerNotification[]> {
    return this.http.get<ProducerNotification[] | { results: ProducerNotification[] }>(`${BASE}/producer/notifications/`).pipe(
      map(data => Array.isArray(data) ? data : (data.results ?? []))
    );
  }

  markNotificationRead(id: number): Observable<unknown> {
    return this.http.patch(`${BASE}/producer/notifications/${id}/read/`, {});
  }

  markAllNotificationsRead(): Observable<unknown> {
    return this.http.post(`${BASE}/producer/notifications/read-all/`, {});
  }
}
