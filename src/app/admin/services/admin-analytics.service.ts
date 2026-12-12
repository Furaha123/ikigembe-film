import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface LiveAnalytics {
  onlineVisitors: number;
  onlineGuests: number;
  onlineAuthenticatedUsers: number;
  activeViewers: number;
  browsingVisitors: number;
  uniqueVisitorsToday: number;
  uniqueVisitorsLast7Days: number;
  uniqueVisitorsLast30Days: number;
  pageViewsToday: number;
  pageViewsLast30Days: number;
  updatedAt: string;
}

export type TrafficRange = 'today' | 'yesterday' | 'last7' | 'last30' | 'custom';
export interface TrafficQuery { range: TrafficRange; start?: string; end?: string }
export interface TrafficBucket { bucket: string; visitors: number; views: number }
export interface TrafficAnalytics {
  from: string;
  to: string;
  updatedAt: string;
  uniqueVisitors: number;
  totalSessions: number;
  pageViews: number;
  guestVisitors: number;
  authenticatedVisitors: number;
  newVisitors: number;
  returningVisitors: number;
  averageSessionSeconds: number | null;
  registrationVisitors: number;
  purchaseVisitors: number;
  registrationConversion: number | null;
  purchaseConversion: number | null;
  topPages: { path: string; views: number }[];
  topMovies: { movie_id: number; title: string | null; views: number }[];
  daily: TrafficBucket[];
  hourly: TrafficBucket[];
}

@Injectable({ providedIn: 'root' })
export class AdminAnalyticsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/admin/analytics`;

  live() {
    return this.http.get<LiveAnalytics>(`${this.base}/live/`);
  }

  traffic({ range, start, end }: TrafficQuery) {
    return this.http.get<TrafficAnalytics>(`${this.base}/overview/`, {
      params: { range, ...(start && end ? { start, end } : {}) },
    });
  }
}
