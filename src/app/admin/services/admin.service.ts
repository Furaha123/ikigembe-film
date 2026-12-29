import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  DashboardOverview,
  ViewerItem,
  ViewerDetail,
  AdminUserFilters,
  AdminUserPage,
  AdminUserRow,
  AdminUserStatus,
  CreateAdminPayload,
  ProducerItem,
  ProducerReport,
  MoviePurchaseList,
  ResetPasswordResponse,
  TransactionHistory,
  WithdrawalItem,
  AdminMovie,
  FilmSubmissionItem,
  FilmLifecycleResult,
  FilmHlsStatusResponse,
  ProducerDocuments,
  ProducerContractItem,
  ContractIdentityDocument,
  RevenueTrendReport,
  TopMovieItem,
  UserGrowthItem,
  WithdrawalSummaryItem,
  PayingUsersReport,
  FilmRevenueShareList,
  FilmRevenueShare,
  FilmRevenueSharePayload,
} from '../models/admin.interface';
import { LifecycleStatus } from '../../shared/utils/film-status';

import { environment } from '../../../environments/environment';

const BASE = environment.apiUrl;
export type ProducerOption = Pick<ProducerItem, 'id' | 'name' | 'studio_name'>;

export interface AdminAuthorizationAccount {
  id: number;
  name: string;
  email: string | null;
  status: AdminUserStatus;
  is_staff: boolean;
  is_superuser: boolean;
  has_full_access: boolean;
  has_direct_permissions: boolean;
  email_verification_required?: boolean;
  granted_permissions?: string[];
  effective_permissions?: string[];
  paused_permissions?: string[];
}

export type AdminAccountSearchResult = Pick<AdminAuthorizationAccount, 'id' | 'name' | 'email'>;

export interface AdminAuthorization {
  account: AdminAuthorizationAccount;
  groups: string[];
  grantable_groups: string[];
  read_only_reason: 'self' | 'protected' | null;
}
@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);

  /** Platform totals, including recorded playback and unique browsers over the last 30 days. */
  getOverview(): Observable<DashboardOverview> {
    return this.http.get<DashboardOverview>(`${BASE}/admin/dashboard/overview/`);
  }

  // Viewers (users)
  getViewers(): Observable<ViewerItem[]> {
    return this.http.get<ViewerItem[]>(`${BASE}/admin/dashboard/viewers/`);
  }

  getUsers(filters: AdminUserFilters, page: number, pageSize: number): Observable<AdminUserPage> {
    const params = this.userFilterParams(filters).set('page', page).set('page_size', pageSize);
    return this.http.get<AdminUserPage>(`${BASE}/admin/dashboard/users/`, { params });
  }

  exportUsers(filters: AdminUserFilters): Observable<Blob> {
    const params = this.userFilterParams(filters).set('export', 'csv');
    return this.http.get(`${BASE}/admin/dashboard/users/`, { params, responseType: 'blob' });
  }


  getAdminAuthorization(id: number) {
    return this.http.get<AdminAuthorization>(`${BASE}/admin/dashboard/users/${id}/authorization/`);
  }

  searchAdminAccounts(search: string) {
    return this.http.get<AdminAccountSearchResult[]>(
      `${BASE}/admin/dashboard/users/authorization/search/`, { params: { search } },
    );
  }

  setAdminGroups(id: number, groups: string[], expectedGroups: string[]) {
    return this.http.put<{ groups: string[] }>(`${BASE}/admin/dashboard/users/${id}/authorization/`, {
      groups,
      expected_groups: expectedGroups,
    });
  }

  createAdmin(payload: CreateAdminPayload): Observable<AdminUserRow> {
    return this.http.post<AdminUserRow>(`${BASE}/admin/dashboard/users/create-admin/`, payload);
  }

  private userFilterParams(filters: AdminUserFilters): HttpParams {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value.trim()) params = params.set(key, value.trim());
    }
    return params;
  }

  suspendUser(id: number): Observable<{ is_active: boolean }> {
    return this.http.post<{ is_active: boolean }>(`${BASE}/admin/dashboard/users/${id}/suspend/`, {});
  }

  deleteUser(id: number): Observable<unknown> {
    return this.http.delete(`${BASE}/admin/dashboard/users/${id}/`);
  }

  // Producers
  getProducers(): Observable<ProducerItem[]> {
    return this.http.get<ProducerItem[]>(`${BASE}/admin/dashboard/producers/`);
  }

  /** Names for the film picker, without calculating financial reports. */
  getProducerOptions(): Observable<ProducerOption[]> {
    return this.http.get<ProducerOption[]>(`${BASE}/admin/dashboard/producers/`, {
      params: { lookup: '1' },
    });
  }

  /** Lifts a suspension. Producers aren't approved by admins: they complete their profile and sign the agreement. */
  reactivateProducer(id: number): Observable<{ profile_complete?: boolean; contract_signed?: boolean }> {
    return this.http.post<{ profile_complete?: boolean; contract_signed?: boolean }>(
      `${BASE}/admin/dashboard/producers/${id}/reactivate/`, {},
    );
  }

  suspendProducer(id: number, reason?: string): Observable<unknown> {
    return this.http.post(`${BASE}/admin/dashboard/producers/${id}/suspend/`, { reason: reason ?? '' });
  }

  getProducerDocuments(id: number): Observable<ProducerDocuments> {
    return this.http.get<ProducerDocuments>(`${BASE}/admin/dashboard/producers/${id}/documents/`);
  }

  // Transactions & withdrawals
  getTransactions(): Observable<TransactionHistory> {
    return this.http.get<TransactionHistory>(`${BASE}/admin/dashboard/transactions/`);
  }

  getWithdrawals(page = 1, search = '', status = ''): Observable<{ results: WithdrawalItem[]; total_results: number; total_pages: number; status_counts?: Record<string, number> }> {
    let params = new HttpParams().set('page', page);
    if (search.trim()) params = params.set('search', search.trim());
    if (status) params = params.set('status', status);
    return this.http.get<{ page: number; results: WithdrawalItem[]; total_results: number; total_pages: number; status_counts?: Record<string, number> }>(
      `${BASE}/admin/dashboard/withdrawals/`, { params }
    );
  }

  approveWithdrawal(id: number): Observable<unknown> {
    return this.http.post(`${BASE}/admin/dashboard/withdrawals/${id}/approve/`, {});
  }

  rejectWithdrawal(id: number): Observable<unknown> {
    return this.http.post(`${BASE}/admin/dashboard/withdrawals/${id}/reject/`, {});
  }

  completeWithdrawal(id: number): Observable<unknown> {
    return this.http.post(`${BASE}/admin/dashboard/withdrawals/${id}/complete/`, {});
  }

  // Movies catalog
  getMovies(page = 1) {
    const params = new HttpParams().set('page', page);
    return this.http.get<{ page: number; results: AdminMovie[]; total_results: number; total_pages: number }>(
      `${BASE}/movies/discover/`, { params },
    );
  }

  // Film submissions (from producers)
  /** `lifecycle` filters by `lifecycle_status` (draft, in_review, …, scheduled, published). */
  getFilmSubmissions(page = 1, lifecycle: LifecycleStatus | '' = '', submission?: string): Observable<{ submissions: FilmSubmissionItem[]; total_results: number; total_pages: number }> {
    let params = new HttpParams().set('page', page);
    if (lifecycle) params = params.set('lifecycle', lifecycle);
    if (submission) params = params.set('submission', submission);
    return this.http.get<{ page: number; total_results: number; total_pages: number; submissions: FilmSubmissionItem[] } | FilmSubmissionItem[]>(
      `${BASE}/admin/dashboard/films/submissions/`, { params }
    ).pipe(
      map(r => Array.isArray(r)
        ? { submissions: r, total_results: r.length, total_pages: 1 }
        : { submissions: r.submissions ?? [], total_results: r.total_results ?? 0, total_pages: r.total_pages ?? 1 }
      )
    );
  }

  /** Put an approved film live from a future moment; `releaseAt` is ISO 8601 with an offset (Kigali +02:00). */
  scheduleFilm(id: number, releaseAt: string): Observable<FilmLifecycleResult> {
    return this.http.post<FilmLifecycleResult>(`${BASE}/admin/dashboard/movies/${id}/schedule/`, { release_at: releaseAt });
  }

  /** Release an approved film now, or put an unpublished one back. */
  publishFilm(id: number): Observable<FilmLifecycleResult> {
    return this.http.post<FilmLifecycleResult>(`${BASE}/admin/dashboard/movies/${id}/publish/`, {});
  }

  /** Take a scheduled or published film off the platform (it stays approved). */
  unpublishFilm(id: number, reason: string): Observable<FilmLifecycleResult> {
    return this.http.post<FilmLifecycleResult>(`${BASE}/admin/dashboard/movies/${id}/unpublish/`, { reason });
  }

  approveFilm(id: number): Observable<{ detail: string; approval_status: FilmSubmissionItem['status'] }> {
    return this.http.post<{ detail: string; approval_status: FilmSubmissionItem['status'] }>(
      `${BASE}/admin/dashboard/movies/${id}/approve/`, {}
    );
  }

  getProducerContracts(): Observable<ProducerContractItem[]> {
    return this.http
      .get<{ count: number; contracts: ProducerContractItem[] }>(`${BASE}/admin/dashboard/contracts/`)
      .pipe(map(r => r.contracts));
  }

  getDefaultFilmPrice(): Observable<number> {
    return this.http.get<{ settings: { default_film_price: number } }>(`${BASE}/admin/dashboard/platform-settings/`)
      .pipe(map(response => response.settings.default_film_price));
  }

  terminateContract(contractId: number, reason: string): Observable<{ contract: ProducerContractItem; unpublished_count: number }> {
    return this.http.post<{ contract: ProducerContractItem; unpublished_count: number }>(
      `${BASE}/admin/dashboard/contracts/${contractId}/terminate/`, { termination_reason: reason },
    );
  }

  /** Fresh 5-minute link to the ID a producer signed with; the API logs every call. */
  getContractIdentityDocument(contractId: number): Observable<ContractIdentityDocument> {
    return this.http.get<ContractIdentityDocument>(`${BASE}/admin/dashboard/contracts/${contractId}/identity-document/`);
  }

  rejectFilm(id: number, reason: string): Observable<unknown> {
    return this.http.post(`${BASE}/admin/dashboard/movies/${id}/reject/`, { reason });
  }

  requestChanges(id: number, note: string): Observable<{ detail: string }> {
    return this.http.post<{ detail: string }>(`${BASE}/admin/dashboard/movies/${id}/request-changes/`, { note });
  }

  getRevenueShares(movieId: number): Observable<FilmRevenueShareList> {
    return this.http.get<FilmRevenueShareList>(`${BASE}/admin/dashboard/movies/${movieId}/revenue-shares/`);
  }

  /**
   * Append a split (shares are never edited or deleted). 400 `{ error }` for
   * retroactive dates, dates outside the contract or before the latest share;
   * `{ percentages: [...] }` when the total isn't 100.
   */
  createRevenueShare(movieId: number, payload: FilmRevenueSharePayload): Observable<FilmRevenueShare> {
    return this.http.post<FilmRevenueShare>(`${BASE}/admin/dashboard/movies/${movieId}/revenue-shares/`, payload);
  }

  getFilmHlsStatus(id: number): Observable<FilmHlsStatusResponse> {
    return this.http.get<FilmHlsStatusResponse>(`${BASE}/admin/dashboard/movies/${id}/hls-status/`);
  }

  removeFilm(id: number): Observable<unknown> {
    return this.http.delete(`${BASE}/admin/dashboard/films/${id}/remove/`);
  }

  createMovie(formData: FormData): Observable<unknown> {
    return this.http.post(`${BASE}/movies/create/`, formData);
  }

  updateMovie(id: number, formData: FormData): Observable<unknown> {
    return this.http.patch(`${BASE}/movies/${id}/update/`, formData);
  }

  deleteMovie(id: number): Observable<unknown> {
    return this.http.delete(`${BASE}/movies/${id}/delete/`);
  }

  featureMovie(id: number, featured: boolean): Observable<unknown> {
    const fd = new FormData();
    fd.append('is_featured', String(featured));
    return this.http.patch(`${BASE}/movies/${id}/update/`, fd);
  }

  // Producer detail report & movie purchases
  getProducerReport(id: number): Observable<ProducerReport> {
    return this.http.get<ProducerReport>(`${BASE}/admin/dashboard/producers/${id}/report/`);
  }

  getMoviePurchases(producerId: number, movieId: number, page = 1): Observable<MoviePurchaseList> {
    return this.http.get<MoviePurchaseList>(
      `${BASE}/admin/dashboard/producers/${producerId}/movies/${movieId}/purchases/?page=${page}`
    );
  }

  resetUserPassword(userId: number): Observable<ResetPasswordResponse> {
    return this.http.post<ResetPasswordResponse>(
      `${BASE}/admin/dashboard/users/${userId}/reset-password/`, {}
    );
  }

  // Viewer detail & payment history
  getViewerDetail(id: number): Observable<ViewerDetail> {
    return this.http.get<ViewerDetail>(`${BASE}/admin/dashboard/viewers/${id}/`);
  }

  getViewerPayments(userId: number): Observable<ViewerPaymentItem[]> {
    return this.http.get<ViewerPaymentItem[]>(`${BASE}/admin/dashboard/viewers/${userId}/payments/`);
  }

  // ── Reports ──────────────────────────────────────────
  getRevenueTrend(
    period: 'monthly' | 'weekly' = 'monthly',
    startDate?: string,
    endDate?: string
  ): Observable<RevenueTrendReport> {
    let url = `${BASE}/admin/dashboard/reports/revenue-trend/?period=${period}&basis=booked`;
    if (startDate) url += `&start_date=${startDate}`;
    if (endDate)   url += `&end_date=${endDate}`;
    return this.http.get<RevenueTrendReport>(url);
  }

  getTopMovies(
    limit = 10,
    sort: 'revenue' | 'views' = 'revenue',
    startDate?: string,
    endDate?: string
  ): Observable<{ results: TopMovieItem[] }> {
    let url = `${BASE}/admin/dashboard/reports/top-movies/?limit=${limit}&sort=${sort}`;
    if (startDate) url += `&start_date=${startDate}`;
    if (endDate)   url += `&end_date=${endDate}`;
    return this.http.get<{ results: TopMovieItem[] }>(url);
  }

  getUserGrowth(startDate?: string, endDate?: string): Observable<{ trend: UserGrowthItem[] }> {
    let url = `${BASE}/admin/dashboard/reports/user-growth/`;
    if (startDate) url += `?start_date=${startDate}`;
    if (endDate)   url += `${startDate ? '&' : '?'}end_date=${endDate}`;
    return this.http.get<{ trend: UserGrowthItem[] }>(url);
  }

  getWithdrawalSummary(startDate?: string, endDate?: string): Observable<{ trend: WithdrawalSummaryItem[] }> {
    let url = `${BASE}/admin/dashboard/reports/withdrawal-summary/`;
    if (startDate) url += `?start_date=${startDate}`;
    if (endDate)   url += `${startDate ? '&' : '?'}end_date=${endDate}`;
    return this.http.get<{ trend: WithdrawalSummaryItem[] }>(url);
  }

  getPayingUsers(page = 1, startDate?: string, endDate?: string, pageSize?: number): Observable<PayingUsersReport> {
    let url = `${BASE}/admin/dashboard/reports/paying-users/?page=${page}`;
    if (startDate) url += `&start_date=${startDate}`;
    if (endDate)   url += `&end_date=${endDate}`;
    if (pageSize)  url += `&page_size=${pageSize}`;
    return this.http.get<PayingUsersReport>(url);
  }
}

export interface ViewerPaymentItem {
  id: number;
  movie_title: string;
  amount: number;
  status: string;
  created_at: string;
}
