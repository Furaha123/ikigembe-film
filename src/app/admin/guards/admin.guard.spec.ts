import { Component } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { firstValueFrom, isObservable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ADMIN_FINANCE_READ, ADMIN_FULL } from '../../core/access/admin-access';
import { authInterceptor } from '../../core/interceptors/auth.interceptor';
import { AuthService } from '../../core/services/auth.service';
import { adminRoutes } from '../admin.routes';
import { AdminLayoutComponent } from '../layout/admin-layout.component';
import { AdminService } from '../services/admin.service';
import { adminGuard } from './admin.guard';

@Component({ template: 'Protected view' })
class ProtectedPage {}

const api = environment.apiUrl;
const me = api + '/auth/me/';
const sessionKey = 'ikigembe_session';
const roleKey = 'ikigembe_role';
const paths = ['dashboard', 'users', 'producers', 'payments', 'genres'];

describe('admin profile lifecycle', () => {
  let auth: AuthService;
  let http: HttpTestingController;

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideTranslateService(),
        { provide: AdminService, useValue: { getOverview: () => of({ pending_submissions: 3 }) } },
        provideRouter([
          {
            path: 'admin', component: AdminLayoutComponent, canActivateChild: [adminGuard],
            children: [
              ...[...paths, 'reports'].map(path => ({
                path, component: ProtectedPage,
                data: adminRoutes.find(route => route.component === AdminLayoutComponent)
                  ?.children?.find(route => route.path === path)?.data,
              })),
            ],
          },
          { path: 'browse', component: ProtectedPage },
          { path: 'login', component: ProtectedPage },
        ]),
      ],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  }

  async function login(permissions?: string[]) {
    const signedIn = firstValueFrom(auth.login('admin@example.com', 'password'));
    http.expectOne(api + '/auth/login/').flush({ access: 'access', user: { role: 'Admin', permissions } });
    await signedIn;
  }

  function check(url: string, checksAdminAccessOnLoad = true) {
    const result = TestBed.runInInjectionContext(() => adminGuard(
      { data: { checksAdminAccessOnLoad } } as unknown as ActivatedRouteSnapshot,
      { url } as RouterStateSnapshot,
    ));
    return isObservable(result) ? firstValueFrom(result) : Promise.resolve(result);
  }

  beforeEach(() => {
    localStorage.removeItem(sessionKey);
    localStorage.removeItem(roleKey);
    spyOnProperty(document, 'visibilityState').and.returnValue('visible');
  });
  afterEach(() => {
    http.verify();
    localStorage.removeItem(sessionKey);
    localStorage.removeItem(roleKey);
  });

  it('uses login permissions through ordinary sidebar navigation and Users ↔ Producers', async () => {
    setup();
    await login([ADMIN_FULL, ADMIN_FINANCE_READ]);
    const harness = await RouterTestingHarness.create('/admin/dashboard');
    for (const path of ['users', 'producers', 'users', 'genres', 'payments']) {
      await harness.navigateByUrl('/admin/' + path);
      expect(TestBed.inject(Router).url).toBe('/admin/' + path);
      expect(harness.routeNativeElement?.textContent).toContain('Protected view');
    }
    http.expectNone(me);
  });

  it('rejects signed-out deep links and hydrates unresolved login permissions once across rapid transitions', async () => {
    setup();
    expect(String(await check('/admin/producers'))).toContain('/login?');
    await login();
    const users = check('/admin/users');
    const producers = check('/admin/producers');
    const profile = firstValueFrom(auth.getMe());
    http.expectOne(me).flush({ role: 'Admin', permissions: [ADMIN_FULL] });
    expect(await users).toBeTrue();
    expect(await producers).toBeTrue();
    expect((await profile).permissions).toEqual([ADMIN_FULL]);
  });

  it('hydrates a reload/deep link from the cookie and requires verified permissions', async () => {
    localStorage.setItem(sessionKey, '1');
    localStorage.setItem(roleKey, 'Admin');
    setup();
    const guarded = check('/admin/payments');
    const hydration = firstValueFrom(auth.syncProfile());
    for (let attempt = 0; attempt < 100; attempt++) {
      const [refresh] = http.match(api + '/auth/token/refresh/');
      if (refresh) {
        refresh.flush({ access: 'refreshed' });
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    await new Promise(resolve => setTimeout(resolve, 0));
    const request = http.expectOne(me);
    expect(request.request.headers.get('Authorization')).toBe('Bearer refreshed');
    request.flush({ role: 'Admin', permissions: [] });
    await hydration;
    expect(String(await guarded)).toBe('/browse');
  });

  it('keeps navigation warm during focus revalidation and preserves permissions on temporary failure', async () => {
    setup();
    const clock = spyOn(Date, 'now').and.returnValue(10_000);
    await login([ADMIN_FULL]);
    window.dispatchEvent(new Event('focus'));
    http.expectNone(me);
    clock.and.returnValue(70_001);
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    const revalidation = http.expectOne(me);
    expect(await check('/admin/producers')).toBeTrue();
    revalidation.error(new ProgressEvent('error'));
    expect(auth.adminPermissions()).toEqual([ADMIN_FULL]);
  });

  it('checks stale denials for newly assigned finance permissions and keeps reports gated on a fresh read', async () => {
    setup();
    const clock = spyOn(Date, 'now').and.returnValue(10_000);
    await login([ADMIN_FULL]);
    expect(String(await check('/admin/payments'))).toBe('/admin/dashboard');
    http.expectNone(me);
    clock.and.returnValue(70_001);
    const payments = check('/admin/payments');
    http.expectOne(me).flush({ permissions: [ADMIN_FULL, ADMIN_FINANCE_READ], groups: ['Finance Reviewer'] });
    expect(await payments).toBeTrue();

    const reports = check('/admin/reports', false);
    http.expectOne(me).error(new ProgressEvent('error'));
    expect(String(await reports)).toBe('/browse');
    expect(auth.adminPermissions()).toContain(ADMIN_FULL);
  });

  it('removes revoked finance screens and redirects, then clears the admin view after suspension', async () => {
    setup();
    await login([ADMIN_FULL, ADMIN_FINANCE_READ]);
    const harness = await RouterTestingHarness.create('/admin/payments');
    auth.refreshProfile().subscribe();
    http.expectOne(me).flush({ role: 'Admin', permissions: [ADMIN_FULL] });
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/admin/dashboard');
    expect(harness.routeNativeElement?.querySelector('a[href="/admin/payments"]')).toBeNull();

    auth.refreshProfile().subscribe();
    http.expectOne(me).flush({ role: 'Admin', account_status: 'suspended', permissions: [] });
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/browse');
    expect(harness.routeNativeElement?.querySelector('router-outlet')).toBeNull();
  });
});
