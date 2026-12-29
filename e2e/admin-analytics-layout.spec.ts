import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

const widths = [360, 768, 1024, 1366, 1920];
const reports = [
  ['revenue', 'revenue-trend'],
  ['movies', 'top-movies'],
  ['users', 'user-growth'],
  ['withdrawals', 'withdrawal-summary'],
  ['paying', 'paying-users'],
  ['ads', 'ads/performance'],
  ['traffic', 'analytics/overview'],
] as const;
const records = Array.from({ length: 12 }, (_, index) => {
  const id = index + 1;
  const month = `2026-${String(id).padStart(2, '0')}-01`;
  return { id, month, total: id * 100 };
});

for (const language of ['en', 'rw']) {
  test(`analytics tables, controls and chart layout in ${language}`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.addInitScript(lang => localStorage.setItem('ikigembe_lang', lang), language);
    await signIn(page, 'admin');
    const requests = new Map<string, number>();
    const payments = records.map(({ id, total }) => ({
      id, movie_title: `Payment ${id}`, amount: total, status: 'Completed', paid_at: '2026-01-15T12:00:00Z',
    }));

    await page.route(/\/api\/admin\/(dashboard\/(reports\/|cms\/ads\/performance\/)|analytics\/overview\/)/, async route => {
      const url = new URL(route.request().url());
      const endpoint = url.pathname.replace(/^.*\/(reports\/|cms\/|admin\/)/, '').replace(/\/$/, '');
      requests.set(endpoint, (requests.get(endpoint) ?? 0) + 1);
      const pageNumber = Number(url.searchParams.get('page') ?? 1);
      const pageSize = Number(url.searchParams.get('page_size'));
      const selected = url.searchParams.get('range') === 'last7' ? records.slice(0, 4) : records;
      const fixtures: Record<string, unknown> = {
        'revenue-trend': {
          trend: records.map(({ month, total }) => ({
            period_start: month, total_revenue: total, producer_share: total * .8, platform_commission: total * .2,
            other_partner_share: 0, purchase_count: total / 100,
          })),
          summary: { total_revenue: 7800, producer_share: 6240, platform_commission: 1560, other_partner_share: 0, purchase_count: 78 },
        },
        'top-movies': {
          results: records.slice(0, 10).map(({ id, total }) => ({
            id, title: `Film ${id} with a long descriptive title`, producer: 'Example Studio',
            total_revenue: total, views: total, purchase_count: id, producer_share: total * .8,
            unique_viewers: id, avg_watch_time_minutes: 10, completion_rate: .5,
          })),
        },
        'user-growth': {
          trend: records.map(({ id, month }) => ({ month, viewers: id, producers: 1, total: id + 1, active_users: id, paying_users: 1 })),
        },
        'withdrawal-summary': {
          trend: records.map(({ month, total }) => ({ month, paid: total, approved: 0, pending: 0, rejected: 0, request_count: 1 })),
        },
        'paying-users': {
          page: pageNumber, total_pages: 3, total_paying_users: records.length,
          results: records.slice((pageNumber - 1) * pageSize, pageNumber * pageSize).map(({ id, total }) => ({
            id, name: `Viewer ${id}`, email: `viewer${id}@example.test`, phone_number: null,
            payment_count: payments.length, total_paid_rwf: total, payments,
          })),
        },
        'ads/performance': records.map(({ id, total }) => ({
          campaign_id: id, campaign_name: `Campaign ${id}`, placement: 'home_banner',
          impressions: total, reach: id, clicks: id, ctr: .01, video_starts: id, video_completes: id, completion_rate: 1,
        })),
        'analytics/overview': {
          from: '2026-01-01', to: '2026-01-12', uniqueVisitors: 12, totalSessions: 12, pageViews: 24,
          guestVisitors: 12, authenticatedVisitors: 0, newVisitors: 12, returningVisitors: 0,
          averageSessionSeconds: null, registrationConversion: 0, purchaseConversion: 0,
          topPages: [{ path: '/films', views: 24 }], topMovies: [], hourly: [],
          daily: selected.map(({ id }) => ({ bucket: `2026-01-${String(id).padStart(2, '0')}T00:00:00+02:00`, visitors: id, views: id * 2 })),
        },
      };
      await route.fulfill({ json: fixtures[endpoint] });
    });

    for (const [report, endpoint] of reports) {
      await page.goto(`/admin/reports?report=${report}`);
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      const workspace = page.locator('app-admin-reports .workspace');
      const navigation = workspace.locator('#report-navigation');
      await expect(navigation.locator('[aria-current="page"]')).toHaveCount(1);
      await expect(navigation.locator('[aria-current="page"]')).toHaveAttribute('href', `/admin/reports?report=${report}`);
      const body = workspace.locator('.report-body');
      if (report === 'ads') await body.locator('button[type="submit"]').click();
      if (report === 'traffic') await body.locator('summary').click();
      const table = body.locator('table').first();
      const rows = table.locator(':scope > tbody > tr');
      const pager = body.locator('app-admin-server-pager').first();
      await expect(rows).toHaveCount(5);
      await expect(pager.locator('.record-range')).toHaveText(/1–5/);

      for (const width of widths) {
        await page.setViewportSize({ width, height: 920 });
        await expect.poll(() => workspace.evaluate(el => el.scrollWidth - el.clientWidth), { message: `${report} at ${width}px` }).toBeLessThanOrEqual(1);
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        await expect(rows).toHaveCount(5);
        if (report === 'revenue' && width >= 1366) {
          await expect.poll(() => body.locator('app-report-metric').evaluateAll(cards => new Set(cards.map(card => card.getBoundingClientRect().top)).size)).toBe(1);
        }
      }

      const before = requests.get(endpoint);
      const lastPage = report === 'movies' ? 2 : 3;
      const footer = table.locator('tfoot');
      const total = report === 'revenue' ? await footer.textContent() : null;
      await pager.locator('button').filter({ hasText: /^2$/ }).click();
      await expect(pager.locator('[aria-current="page"]')).toHaveText('2');
      await expect(rows).toHaveCount(5);
      if (lastPage === 3) {
        await pager.locator('button').filter({ hasText: /^3$/ }).click();
        await expect(rows).toHaveCount(2);
      }
      expect(requests.get(endpoint)).toBe((before ?? 0) + (report === 'paying' ? 2 : 0));

      if (report === 'revenue') {
        expect(await footer.textContent()).toBe(total);
        await table.locator('.sort-button').nth(1).click();
        await expect(pager.locator('[aria-current="page"]')).toHaveText('1');
        await expect(rows).toHaveCount(5);
        expect(requests.get(endpoint)).toBe(before);
      }
      if (report === 'paying') {
        await rows.first().locator('button').click();
        const paymentHistory = table.locator('table');
        const paymentPager = body.locator('.payments-table app-admin-server-pager');
        await expect(paymentHistory.locator('tbody tr')).toHaveCount(5);
        await paymentPager.locator('button').filter({ hasText: /^3$/ }).click();
        await expect(paymentHistory.locator('tbody tr')).toHaveCount(2);
        expect(requests.get(endpoint)).toBe((before ?? 0) + 2);
      }
      if (report === 'traffic') {
        await body.locator('.traffic-header .traffic-buttons button').nth(2).click();
        await body.locator('summary').click();
        await expect(rows).toHaveCount(4);
        await expect(pager.locator('nav')).toHaveCount(0);
      }
    }
  });
}
