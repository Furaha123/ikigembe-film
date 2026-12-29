import { Routes } from '@angular/router';
import { HttpBackend, HttpXhrBackend, provideHttpClient, withInterceptors } from '@angular/common/http';
import { authInterceptor } from '../core/interceptors/auth.interceptor';
import { AdminCmsService } from './services/admin-cms.service';
import { adminGuard, adminUnsavedChangesGuard } from './guards/admin.guard';
import { marketplaceGuard, marketplaceRoute } from '../core/access/marketplace.guard';
import { AdminLayoutComponent } from './layout/admin-layout.component';

// Mark routes whose initial reads and subsequent actions enforce current admin access in Django.
export const adminRoutes: Routes = [
  {
    path: '',
    redirectTo: 'dashboard',
    pathMatch: 'full',
  },
  {
    path: '',
    component: AdminLayoutComponent,
    canActivateChild: [adminGuard],
    children: [
      {
        path: 'dashboard',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/dashboard/admin-dashboard.component').then(m => m.AdminDashboardComponent),
      },
      {
        path: 'users',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/users/admin-users.component').then(m => m.AdminUsersComponent),
      },
      {
        path: 'access',
        canDeactivate: [adminUnsavedChangesGuard],
        loadComponent: () => import('./pages/access/admin-access.component').then(m => m.AdminAccessComponent),
      },
      {
        path: 'payments',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/payments/admin-payments.component').then(m => m.AdminPaymentsComponent),
      },
      {
        path: 'film-requests',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/film-requests/admin-film-requests.component').then(m => m.AdminFilmRequestsComponent),
      },
      {
        path: 'transcodes',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/transcodes/admin-transcodes.component').then(m => m.AdminTranscodesComponent),
      },
      {
        path: 'genres',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/genres/admin-genres.component').then(m => m.AdminGenresComponent),
      },
      {
        path: 'platform-settings',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/platform-settings/admin-platform-settings.component').then(m => m.AdminPlatformSettingsComponent),
      },
      {
        path: 'finance',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/finance/admin-finance.component').then(m => m.AdminFinanceComponent),
      },
      {
        path: 'payouts',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/payouts/admin-payouts.component').then(m => m.AdminPayoutsComponent),
      },
      {
        path: 'audit-log',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/audit-log/admin-audit-log.component').then(m => m.AdminAuditLogComponent),
      },
      {
        path: 'producers',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/producers/admin-producers.component').then(m => m.AdminProducersComponent),
      },
      {
        path: 'movies',
        loadComponent: () => import('./pages/movies/admin-movies.component').then(m => m.AdminMoviesComponent),
      },
      {
        path: 'movies/create',
        loadComponent: () => import('./pages/movie-form/admin-movie-form.component').then(m => m.AdminMovieFormComponent),
      },
      {
        path: 'movies/edit/:id',
        loadComponent: () => import('./pages/movie-form/admin-movie-form.component').then(m => m.AdminMovieFormComponent),
      },
      {
        path: 'withdrawals',
        redirectTo: 'payouts',
        pathMatch: 'full',
      },
      {
        path: 'contracts',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/contracts/admin-contracts.component').then(m => m.AdminContractsComponent),
      },
      { path: 'cms', redirectTo: 'cms/pages', pathMatch: 'full' },
      {
        path: 'cms/pages',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/cms/admin-cms-pages.component').then(m => m.AdminCmsPagesComponent),
      },
      {
        path: 'cms/ads',
        data: { checksAdminAccessOnLoad: true },
        providers: [
          provideHttpClient(withInterceptors([authInterceptor])),
          { provide: HttpBackend, useExisting: HttpXhrBackend },
          AdminCmsService,
        ],
        loadComponent: () => import('./pages/cms/admin-cms-ads.component').then(m => m.AdminCmsAdsComponent),
      },
      {
        path: 'homepage',
        data: { checksAdminAccessOnLoad: true },
        canDeactivate: [adminUnsavedChangesGuard],
        loadComponent: () => import('./pages/homepage/admin-homepage.component').then(m => m.AdminHomepageComponent),
      },
      {
        path: 'marketplace',
        canActivate: [marketplaceGuard],
        data: marketplaceRoute('moderation', { checksAdminAccessOnLoad: true }),
        loadComponent: () => import('./pages/marketplace/admin-marketplace.component').then(m => m.AdminMarketplaceComponent),
      },
      {
        path: 'marketplace/members',
        canActivate: [marketplaceGuard],
        data: marketplaceRoute('moderation', { checksAdminAccessOnLoad: true }),
        loadComponent: () => import('./pages/marketplace-members/admin-marketplace-members.component').then(m => m.AdminMarketplaceMembersComponent),
      },
      {
        path: 'marketplace-settings',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/marketplace-settings/admin-marketplace-settings.component').then(m => m.AdminMarketplaceSettingsComponent),
      },
      {
        path: 'reports',
        loadComponent: () => import('./pages/reports/admin-reports.component').then(m => m.AdminReportsComponent),
      },
      {
        path: 'abuse-reports',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/abuse-reports/admin-abuse-reports.component').then(m => m.AdminAbuseReportsComponent),
      },
      {
        path: 'reports/monthly',
        data: { checksAdminAccessOnLoad: true },
        loadComponent: () => import('./pages/monthly-reports/admin-monthly-reports.component').then(m => m.AdminMonthlyReportsComponent),
      },
      {
        path: 'settings',
        loadComponent: () => import('../pages/profile/profile.component').then(m => m.ProfileComponent),
        // Rendered inside the dashboard layout, so the page skips the site header.
        data: { embedded: true },
      },
    ],
  },
];
