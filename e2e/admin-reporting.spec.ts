import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

const reports = {
  revenue: 'app-revenue-trend',
  movies: 'app-top-movies',
  users: 'app-user-growth',
  traffic: 'app-traffic-analytics',
  ads: 'app-ad-performance',
  withdrawals: 'app-withdrawal-summary',
  paying: 'app-paying-users',
} as const;

test('reporting workspace fits all report views at five widths in English and Kinyarwanda', async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, 'admin');
  await page.goto('/admin/reports/monthly');
  await expect(page.locator('app-admin-monthly-reports h1')).toBeVisible();
  // Generate one immutable snapshot in the isolated E2E database.
  await page.locator('app-admin-monthly-reports .page-header > form button[type=submit]').click();
  await expect(page.locator('#report-title')).toBeVisible();
  for (const format of ['PDF', 'CSV']) {
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: format, exact: true }).click();
    expect((await downloading).suggestedFilename()).toMatch(new RegExp(`ikigembe-report-\\d{4}-\\d{2}-v\\d+\\.${format.toLowerCase()}$`));
  }

  for (const language of ['en', 'rw']) {
    await page.evaluate(lang => localStorage.setItem('ikigembe_lang', lang), language);
    await page.goto('/admin/reports');
    await expect(page.locator('html')).toHaveAttribute('lang', language);

    for (const width of [360, 768, 1024, 1366, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      if (width === 1366) {
        const chart = page.locator('app-revenue-trend canvas');
        await expect(chart).toBeVisible();
        const initialWidth = (await chart.boundingBox())!.width;
        const navigation = page.locator('.workspace-heading button');
        await navigation.click();
        await expect.poll(async () => (await chart.boundingBox())!.width).toBeGreaterThan(initialWidth);
        await navigation.click();
      }
      for (const [key, selector] of Object.entries(reports)) {
        await page.locator(`#report-navigation a[href$="report=${key}"]`).click();
        await expect(page.locator(selector)).toBeVisible();
        if (['revenue', 'movies', 'users', 'withdrawals', 'paying'].includes(key)) {
          await expect(page.locator(`${selector} .report-section`)).toHaveAttribute('aria-busy', 'false');
          for (const field of await page.locator('.date-form input').all()) {
            const box = (await field.boundingBox())!;
            expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
          }
        }
        if (key === 'ads') {
          const response = page.waitForResponse(res => res.url().includes('/ads/performance/') && res.ok());
          await page.locator('app-ad-performance button[type=submit]').click();
          await response;
        }
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }

      await page.locator('app-reporting-tabs a[href="/admin/reports/monthly"]').click();
      await expect(page.locator('#report-title')).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.locator('app-reporting-tabs a[href="/admin/reports"]').click();
    }
  }
});

