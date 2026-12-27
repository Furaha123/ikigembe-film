export const ADMIN_FULL = 'users.full_admin';
export const ADMIN_FINANCE_READ = 'users.view_finance';
export const ADMIN_WITHDRAWAL_REVIEW = 'users.review_withdrawal';
export const ADMIN_WITHDRAWAL_APPROVAL = 'users.approve_withdrawal';
export const ADMIN_CREATE = 'users.create_admin';
export const ADMIN_ASSIGN = 'users.assign_admin_permissions';

const FINANCE_ROUTES = new Set(['payments', 'finance', 'payouts', 'withdrawals', 'reports/monthly']);

export function canOpenAdminRoute(path: string, permissions: readonly string[]): boolean {
  const route = path.replace(/^\/?admin\/?/, '').split(/[?#]/, 1)[0];
  if (route === 'access') return permissions.includes(ADMIN_CREATE) || permissions.includes(ADMIN_ASSIGN);
  if (route === 'reports') return permissions.includes(ADMIN_FULL) || permissions.includes(ADMIN_FINANCE_READ);
  if (FINANCE_ROUTES.has(route)) return permissions.includes(ADMIN_FINANCE_READ);
  return permissions.includes(ADMIN_FULL);
}

export function adminLanding(permissions: readonly string[]): string {
  const candidates = ['/admin/dashboard', '/admin/payments', '/admin/access'];
  return candidates.find(path => canOpenAdminRoute(path, permissions)) ?? '/browse';
}
