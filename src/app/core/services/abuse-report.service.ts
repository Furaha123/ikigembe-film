import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Actor targets use the actor's account id (as in the producer directory). */
export type AbuseTargetType = 'film' | 'casting_call' | 'actor';
export type AbuseCategory = 'copyright' | 'sexual' | 'violence' | 'hate' | 'scam' | 'impersonation'
  | 'minor_safety' | 'spam' | 'other';
export type AbuseStatus = 'open' | 'actioned' | 'dismissed';

export const ABUSE_CATEGORIES: AbuseCategory[] = [
  'copyright', 'sexual', 'violence', 'hate', 'scam', 'impersonation', 'minor_safety', 'spam', 'other',
];

export interface AbuseReport {
  id: number;
  target_type: AbuseTargetType;
  target_id: number;
  target_label: string;
  category: AbuseCategory;
  status: AbuseStatus;
  created_at: string;
  /** True when this person already had an open report on the item (nothing new was filed). */
  already_reported?: boolean;
}

export type AbusePriority = 'urgent' | 'standard';

export interface AdminAbuseReport extends AbuseReport {
  admin_link: string;
  open_reports_for_item: number;
}

export interface AdminAbuseReportDetail extends AdminAbuseReport {
  details: string;
  resolution_note: string;
  reviewed_at: string | null;
  content_owner: string | null;
  reporter_reference: number;
  history: Pick<AdminAbuseReportDetail, 'id' | 'category' | 'status' | 'reviewed_at'>[];
}

export interface AbuseQueueFilters {
  status?: AbuseStatus | '';
  target_type?: AbuseTargetType | '';
  category?: AbuseCategory | '';
  priority?: AbusePriority | '';
  search?: string;
  from_date?: string;
  to_date?: string;
  page?: number;
  page_size?: number;
}

export interface AbuseQueuePage {
  results: AdminAbuseReport[];
  counts: Record<AbuseStatus, number>;
  count?: number;
  urgent_count?: number;
}

/** Reporting public content, and the admin review queue. Reports never remove content by themselves. */
@Injectable({ providedIn: 'root' })
export class AbuseReportService {
  private readonly http = inject(HttpClient);

  report(body: { target_type: AbuseTargetType; target_id: number; category: AbuseCategory; details?: string }): Observable<AbuseReport> {
    return this.http.post<AbuseReport>(`${environment.apiUrl}/abuse-reports/`, body);
  }

  adminList(filters: AbuseQueueFilters = {}): Observable<AbuseQueuePage> {
    let params = new HttpParams().set('status', filters.status ?? 'open').set('summary', '1');
    for (const [key, value] of Object.entries(filters)) {
      if (value) params = params.set(key, value);
    }
    return this.http.get<AbuseQueuePage>(
      `${environment.apiUrl}/admin/dashboard/abuse-reports/`, { params });
  }

  adminDetail(id: number): Observable<AdminAbuseReportDetail> {
    return this.http.get<AdminAbuseReportDetail>(`${environment.apiUrl}/admin/dashboard/abuse-reports/${id}/`, {
      transferCache: false,
    });
  }

  resolve(id: number, status: 'actioned' | 'dismissed', note: string): Observable<AbuseReport> {
    return this.http.post<AbuseReport>(`${environment.apiUrl}/admin/dashboard/abuse-reports/${id}/resolve/`, { status, note });
  }
}
