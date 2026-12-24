import { inject, PLATFORM_ID } from '@angular/core';
import { CanActivateChildFn, CanDeactivateFn, Router } from '@angular/router';
import { isPlatformBrowser } from '@angular/common';
import { AuthService, VERIFY_EMAIL_REQUIRED_URL } from '../../core/services/auth.service';
import { loginRedirect } from '../../core/guards/auth.guard';
import { HasUnsavedChanges, unsavedChangesGuard } from '../../core/guards/unsaved-changes.guard';
import { adminLanding, canOpenAdminRoute } from '../../core/access/admin-access';
import { RETURN_URL_PARAM } from '../../shared/utils/safe-redirect';
import { map } from 'rxjs/operators';

export const adminGuard: CanActivateChildFn = (route, state) => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;

  const auth = inject(AuthService);
  const router = inject(Router);
  const login = () => loginRedirect(router, state.url);
  const verification = () => router.createUrlTree([VERIFY_EMAIL_REQUIRED_URL], {
    queryParams: { [RETURN_URL_PARAM]: state.url },
  });
  if (!auth.isLoggedIn()) return login();

  const allowed = () => auth.accountStatus() === 'active'
    && canOpenAdminRoute(state.url, auth.adminPermissions());
  const landing = () => router.parseUrl(auth.accountStatus() === 'active'
    ? adminLanding(auth.adminPermissions()) : '/browse');
  const checksAdminAccessOnLoad = route.data['checksAdminAccessOnLoad'] === true;

  if (auth.hasVerifiedProfile() && !auth.emailUnverified()) {
    if (allowed() && checksAdminAccessOnLoad) return true;
    if (!allowed() && !auth.isProfileStale()) return landing();
  }

  return auth.refreshProfile().pipe(map(synced => {
    if (!auth.isLoggedIn()) return login();
    if (auth.emailUnverified()) return verification();
    if (!synced) {
      const canStay = router.url.startsWith('/admin/') && auth.accountStatus() === 'active'
        && canOpenAdminRoute(router.url, auth.adminPermissions());
      return canStay ? false : router.parseUrl('/browse');
    }
    return allowed() ? true : landing();
  }));
};

export const adminUnsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> =
  (component, route, current, next) => {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;
    const auth = inject(AuthService);
    if (!auth.isLoggedIn() || auth.emailUnverified() || auth.accountStatus() !== 'active'
        || !canOpenAdminRoute(current.url, auth.adminPermissions())) return true;
    return unsavedChangesGuard(component, route, current, next);
  };
