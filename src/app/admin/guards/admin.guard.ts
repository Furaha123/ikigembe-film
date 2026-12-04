import { inject, PLATFORM_ID } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { isPlatformBrowser } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';
import { loginRedirect } from '../../core/guards/auth.guard';
import { adminLanding, canOpenAdminRoute } from '../../core/access/admin-access';
import { map } from 'rxjs/operators';

export const adminGuard: CanActivateChildFn = (_route, state) => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;

  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isLoggedIn()) return loginRedirect(router, state.url);
  return auth.refreshProfile().pipe(map(() => {
    const permissions = auth.adminPermissions();
    if (canOpenAdminRoute(state.url, permissions)) return true;
    return router.createUrlTree([adminLanding(permissions)]);
  }));
};
