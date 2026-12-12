import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

test.skip(process.env.E2E_TRAFFIC_TEST !== '1', 'Run against an isolated analytics-enabled test database.');

test('public visitor identity survives navigation, tabs, and login while admin traffic is excluded', async ({ browser, baseURL }) => {
  const adminContext = await browser.newContext({ baseURL, extraHTTPHeaders: { DNT: '1' } });
  const visitor = await browser.newContext({ baseURL, userAgent: 'Mozilla/5.0 IkigembeTrafficIntegration' });
  try {
    const dashboard = await adminContext.newPage();
    await signIn(dashboard, 'admin');
    await dashboard.goto('/admin/dashboard');
    const online = dashboard.locator('.scard').filter({ hasText: 'Online Now' });
    const total = online.locator('.scard__value');
    await expect(total).toHaveText('0');

    const tab = await visitor.newPage();
    await tab.bringToFront();
    const initial = tab.waitForResponse(response => response.url().endsWith('/analytics/presence/heartbeat/') && response.ok());
    await tab.goto('/');
    await initial;
    await dashboard.bringToFront();
    await dashboard.reload();
    await expect(total).toHaveText('1');
    await expect(online).toContainText('1 guests');

    await tab.bringToFront();
    const catalog = tab.waitForResponse(response => response.url().endsWith('/analytics/presence/heartbeat/') && response.ok());
    await tab.goto('/films?genre=drama');
    await catalog;
    const secondTab = await visitor.newPage();
    const secondHeartbeat = secondTab.waitForResponse(response => response.url().endsWith('/analytics/presence/heartbeat/') && response.ok());
    await secondTab.goto('/about');
    await secondHeartbeat;
    await dashboard.bringToFront();
    await dashboard.reload();
    await expect(total).toHaveText('1');

    await tab.bringToFront();
    const authenticated = tab.waitForResponse(response => response.url().endsWith('/analytics/presence/heartbeat/') &&
      response.ok() && !!response.request().headers().authorization);
    await signIn(tab, 'viewer');
    await authenticated;
    await dashboard.bringToFront();
    await dashboard.reload();
    await expect(online).toContainText('1 signed in');
    await expect(total).toHaveText('1');
    await tab.bringToFront();
    const signedOut = tab.waitForResponse(response => response.url().endsWith('/analytics/presence/heartbeat/') &&
      response.ok() && response.request().postDataJSON()?.signed_out === true);
    await tab.locator('app-header .user-menu-trigger').click();
    await tab.locator('app-header').getByRole('button', { name: 'Sign Out' }).click();
    await signedOut;
    await dashboard.bringToFront();
    await dashboard.reload();
    await expect(online).toContainText('1 guests');
    await expect(total).toHaveText('1');

    await dashboard.getByRole('link', { name: /Online Now/ }).click();
    const report = dashboard.getByRole('region', { name: 'Traffic Analytics' });
    await expect(report.getByText('/films', { exact: true })).toBeVisible();
    await expect(report.getByText('/admin/dashboard', { exact: true })).toHaveCount(0);

    await dashboard.route('**/api/admin/analytics/live/', route => route.fulfill({ status: 503, json: {} }));
    await dashboard.goto('/admin/dashboard');
    await expect(online).toContainText('Unavailable');
    await expect(total).toHaveText('—');
  } finally {
    await adminContext.close();
    await visitor.close();
  }
});
