import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { DestroyRef, Injectable, Injector, PLATFORM_ID, inject } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, firstValueFrom, pairwise, timeout as rxTimeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

export type ClientEventName = 'page_view' | 'trailer_play' | 'checkout_open' | 'casting_view';

export interface VisitorContext {
  visitor: string;
  session: string;
  tab: string;
  path: string;
}

interface EventData {
  path?: string;
  movie_id?: number;
  object_type?: string;
  object_id?: number;
  props?: Record<string, string>;
}

interface QueuedEvent extends EventData {
  id: string;
  visitor: string;
  session: string;
  name: ClientEventName;
  at: string;
  path: string;
}

interface BrowserSession { id: string; touchedAt: number }

const VISITOR_KEY = 'ikigembe_visitor';
const SESSION_KEY = 'ikigembe_analytics_session';
const CONSENT_KEY = 'ikigembe_analytics_consent';
const ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
const PUBLIC_ROUTE = /^\/(?:films|browse|about|privacy|terms|contact|refund-policy|pricing|login|register|actors-casting|casting(?:\/\d+)?|producers(?:\/\d+)?|movie\/\d+|pages\/[a-zA-Z0-9_-]{1,100})?\/?$/;
const FLUSH_MS = 5000;
const HEARTBEAT_MS = 30_000;
const SESSION_IDLE_MS = 30 * 60_000;
const MAX_BATCH = 20;
const RETRY_LIMIT = 3;

/** Public presence and page views share one random browser identity across auth transitions. */
@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly queue: QueuedEvent[] = [];
  private readonly retryTimers = new Set<ReturnType<typeof setTimeout>>();
  private flushTimer?: ReturnType<typeof setTimeout>;
  private heartbeatTimer?: ReturnType<typeof setTimeout>;
  private request?: AbortController;
  private started = false;
  private destroyed = false;
  private browserVisitor?: string;
  private tab?: string;
  private session?: BrowserSession;
  private path = '';
  private retryAuthAt = 0;
  private signedOut = false;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.document.removeEventListener('visibilitychange', this.visibilityChanged);
      this.document.defaultView?.removeEventListener('online', this.resume);
      this.document.defaultView?.removeEventListener('storage', this.storageChanged);
      this.request?.abort();
      clearTimeout(this.heartbeatTimer);
      clearTimeout(this.flushTimer);
      this.retryTimers.forEach(timer => clearTimeout(timer));
    });
  }

  start(router: Router): void {
    if (!this.browser || this.started) return;
    this.started = true;
    router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(event => this.visit(event.urlAfterRedirects));
    const auth = this.injector.get(AuthService);
    toObservable(auth.isLoggedIn, { injector: this.injector }).pipe(
      pairwise(), takeUntilDestroyed(this.destroyRef),
    ).subscribe(([wasAuthenticated, authenticated]) => {
      this.signedOut = wasAuthenticated && !authenticated;
      this.resume();
    });
    this.document.addEventListener('visibilitychange', this.visibilityChanged);
    this.document.defaultView?.addEventListener('online', this.resume);
    this.document.defaultView?.addEventListener('storage', this.storageChanged);
    if (router.navigated) this.visit(router.url);
  }

  context(path = this.path): VisitorContext | undefined {
    if (!this.allowed() || !path) return;
    const visitor = this.visitorId();
    const tab = this.tab ??= this.randomId();
    const session = this.activeSession();
    if (visitor && tab && session) return { visitor, tab, session, path };
    return;
  }

  track(name: ClientEventName, data: EventData = {}): void {
    if (!this.allowed()) return;
    const path = this.cleanPath(data.path ?? (this.path || this.document.location?.pathname || '/'));
    const context = this.context(path);
    const id = this.randomId();
    if (!context || !id) return;
    this.queue.push({ ...data, id, visitor: context.visitor, session: context.session, name, at: new Date().toISOString(), path });
    if (this.queue.length >= MAX_BATCH) this.flush();
    else this.flushTimer ??= setTimeout(() => this.flush(), FLUSH_MS);
  }

  flush(): void {
    clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    if (!this.allowed()) {
      this.queue.length = 0;
      return;
    }
    const token = this.accessToken();
    while (this.queue.length) {
      this.sendEvents(this.queue.splice(0, MAX_BATCH), token);
    }
  }

  private visit(url: string): void {
    this.path = this.cleanPath(url);
    if (this.path && this.allowed()) {
      this.track('page_view', { path: this.path });
      this.flush();
    }
    this.resume();
  }

  private readonly visibilityChanged = () => {
    if (this.document.visibilityState === 'hidden') this.flush();
    this.resume();
  };

  private readonly storageChanged = (event: StorageEvent) => {
    if (event.key === CONSENT_KEY) {
      if (!this.allowed()) this.queue.length = 0;
      this.resume();
    }
    if (event.key === VISITOR_KEY && event.newValue && ID_PATTERN.test(event.newValue)) {
      this.browserVisitor = event.newValue;
    }
  };

  private readonly resume = () => {
    clearTimeout(this.heartbeatTimer);
    if (this.request) {
      this.request.abort();
      this.request = undefined;
    }
    if (!this.path || this.document.visibilityState === 'hidden' || !this.allowed()) return;
    void this.sendHeartbeat();
  };

  private async sendHeartbeat(retry = 0): Promise<void> {
    const context = this.context();
    if (!context || this.destroyed) return;
    const request = new AbortController();
    this.request = request;
    const timeout = setTimeout(() => request.abort(), 10_000);
    let delay = HEARTBEAT_MS;
    let attempt = 0;
    try {
      const token = this.accessToken() ?? await this.backgroundAccessToken();
      if (request.signal.aborted) return;
      const signedOut = this.signedOut && !token;
      let response = await this.post('presence/heartbeat/',
        { ...context, ...(signedOut ? { signed_out: true } : {}) }, token, request.signal);
      if (signedOut && response.ok && !request.signal.aborted) this.signedOut = false;
      if (response.status === 401 && token && !request.signal.aborted) {
        const refreshed = await this.backgroundAccessToken(token);
        if (!request.signal.aborted) {
          response = await this.post('presence/heartbeat/', context, refreshed, request.signal);
        }
      }
      if ((response.status === 429 || response.status >= 500) && retry < RETRY_LIMIT) {
        attempt = retry + 1;
        delay = 1000 * 2 ** retry;
      }
    } catch {
      if (retry < RETRY_LIMIT) {
        attempt = retry + 1;
        delay = 1000 * 2 ** retry;
      }
    } finally {
      clearTimeout(timeout);
      if (this.request === request && !this.destroyed) {
        this.request = undefined;
        this.heartbeatTimer = setTimeout(() => void this.sendHeartbeat(attempt), delay);
      }
    }
  }

  private sendEvents(events: QueuedEvent[], token: string | null, retry = 0): void {
    const again = () => {
      if (retry >= RETRY_LIMIT || this.destroyed || !this.allowed()) return;
      const timer = setTimeout(() => {
        this.retryTimers.delete(timer);
        if (this.allowed()) this.sendEvents(events, token, retry + 1);
      }, 1000 * 2 ** retry);
      this.retryTimers.add(timer);
    };
    this.post('events/', { events }, token).then(response => {
      if (response.status >= 500 || response.status === 429) again();
    }).catch(again);
  }

  private post(path: string, body: object, token: string | null, signal?: AbortSignal): Promise<Response> {
    return fetch(`${environment.apiUrl}/analytics/${path}`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal,
    });
  }

  private accessToken(): string | null {
    try {
      return this.injector.get(AuthService).getAccessToken();
    } catch {
      return null;
    }
  }

  private async backgroundAccessToken(rejected?: string): Promise<string | null> {
    const auth = this.injector.get(AuthService);
    if (!auth.isLoggedIn() || Date.now() < this.retryAuthAt) return null;
    try {
      return await firstValueFrom(auth.refreshAccessToken(rejected, true).pipe(rxTimeout(8000)));
    } catch {
      this.retryAuthAt = Date.now() + 60_000;
      return null;
    }
  }

  private allowed(): boolean {
    const window = this.document.defaultView;
    if (!this.browser || !window || this.destroyed || window.navigator.doNotTrack === '1' ||
        (window.navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return false;
    try {
      const consent = window.localStorage.getItem(CONSENT_KEY);
      return consent !== 'denied' && (!this.requiresConsent() || consent === 'granted');
    } catch {
      return !this.requiresConsent();
    }
  }

  private requiresConsent(): boolean {
    return this.document.querySelector('meta[name="ikigembe-analytics-consent"]')?.getAttribute('content') === 'required';
  }

  private cleanPath(url: string): string {
    const path = url.split(/[?#]/, 1)[0];
    return PUBLIC_ROUTE.test(path) ? (path.replace(/\/$/, '') || '/') : '';
  }

  private visitorId(): string | undefined {
    if (this.browserVisitor) return this.browserVisitor;
    let id = this.randomId();
    try {
      const stored = this.document.defaultView?.localStorage.getItem(VISITOR_KEY);
      if (stored && ID_PATTERN.test(stored) && stored !== 'no-storage-visitor') id = stored;
      else if (id) this.document.defaultView?.localStorage.setItem(VISITOR_KEY, id);
    } catch { /* Random in-memory identity while storage is blocked. */ }
    return this.browserVisitor = id;
  }

  private activeSession(): string | undefined {
    const now = Date.now();
    let session = this.session;
    try {
      const stored = this.document.defaultView?.localStorage.getItem(SESSION_KEY);
      if (stored) {
        const candidate = JSON.parse(stored) as Partial<BrowserSession>;
        if (typeof candidate.id === 'string' && ID_PATTERN.test(candidate.id) &&
            typeof candidate.touchedAt === 'number' && candidate.touchedAt <= now) {
          session = { id: candidate.id, touchedAt: candidate.touchedAt };
        }
      }
    } catch { /* Retain the in-memory session. */ }
    const id = session && now - session.touchedAt < SESSION_IDLE_MS ? session.id : this.randomId();
    if (!id) return;
    this.session = { id, touchedAt: now };
    try {
      this.document.defaultView?.localStorage.setItem(SESSION_KEY, JSON.stringify(this.session));
    } catch { /* Local storage is optional. */ }
    return id;
  }

  private randomId(): string | undefined {
    const crypto = this.document.defaultView?.crypto;
    return crypto ? Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, '0')).join('') : undefined;
  }
}
