import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { AuthService, SKIP_AUTH } from '../services/auth.service';
import { environment } from '../../../environments/environment';

function withBearer(req: HttpRequest<unknown>, token: string) {
  return req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

/** The API's answer for an account whose email address isn't verified yet. */
function isEmailUnverified(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 403
    && (error.error as { code?: unknown } | null)?.code === 'email_unverified';
}

/**
 * Adds the in-memory access token to API requests. On a 401 it refreshes the
 * token once (from the httpOnly cookie) and retries; if the refresh is refused,
 * AuthService ends the session. A 403 `email_unverified` shows the verification
 * prompt (the error still reaches the caller).
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.context.get(SKIP_AUTH) || !req.url.startsWith(environment.apiUrl)) return next(req);

  const auth = inject(AuthService);
  const generation = auth.sessionVersion();
  return auth.ensureAccessToken().pipe(
    switchMap((token) => {
      if (generation !== auth.sessionVersion()) {
        return throwError(() => new HttpErrorResponse({ status: 401 }));
      }
      return next(token ? withBearer(req, token) : req).pipe(
        catchError((error: unknown) => {
          if (!token || generation !== auth.sessionVersion()
            || !(error instanceof HttpErrorResponse) || error.status !== 401) {
            return throwError(() => error);
          }
          if (['session_terminated', 'user_inactive', 'user_not_found'].includes(error.error?.code)) {
            auth.rejectSession(generation);
            return throwError(() => error);
          }
          return auth.refreshAccessToken(token).pipe(
            catchError(() => throwError(() => error)),
            switchMap((fresh) => next(withBearer(req, fresh)).pipe(
              catchError((retryError: unknown) => {
                if (retryError instanceof HttpErrorResponse && retryError.status === 401) {
                  auth.rejectSession(generation);
                }
                return throwError(() => retryError);
              }),
            )),
          );
        }),
      );
    }),
    catchError((error: unknown) => {
      if (generation === auth.sessionVersion() && auth.isLoggedIn()
          && error instanceof HttpErrorResponse && error.status === 403) {
        if (isEmailUnverified(error)) {
          auth.markEmailUnverified();
        } else if (req.url.split('?', 1)[0] !== `${auth.baseUrl}/auth/me/`
            && (auth.adminPermissions().length > 0 || req.url.startsWith(`${auth.baseUrl}/admin/`)
              || req.url.startsWith(`${auth.baseUrl}/marketplace/admin/`))) {
          auth.revalidateAfterAuthorizationDenial();
        }
      }
      return throwError(() => error);
    }),
  );
};
