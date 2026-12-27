import { expect, Locator, test } from '@playwright/test';
import { signIn, filmId, FILMS } from './support/session';
import { kigaliToday } from '../src/app/producer/pages/movies/movie-detail/analytics-report';

const WIDTHS = [360, 768, 1024, 1366, 1920];

async function fits(region: Locator): Promise<void> {
  await expect.poll(() => region.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
}

test('producer movie management fits the shell and preserves report interactions', async ({ page, request }) => {
  const id = await filmId(request, FILMS.released);
  const end = kigaliToday();
  const day = new Date(Date.parse(end) - 86_400_000).toISOString().slice(0, 10);
  let reportRequests = 0;
  let shouldFail = false;
  let empty = false;

  await page.route(`**/api/producer/dashboard/movies/${id}/`, async route => {
    const response = await route.fetch();
    const film = await response.json();
    await route.fulfill({ response, json: {
      ...film, thumbnail_url: '/assets/auth.bg.jpg', title: 'E2E Released Film',
      trailer_url: '/sample-trailer.mp4', overview: 'A film synopsis for the producer.',
      cast: 'Ange, Uwase, Mukamana', price: 731,
    } });
  });
  await page.route(`**/api/producer/dashboard/movies/${id}/analytics/?*`, async route => {
    reportRequests++;
    const params = new URL(route.request().url()).searchParams;
    expect(params.get('report')).toBe('kigali');
    if (reportRequests === 1) {
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      const actual = await response.json();
      expect(actual.report.timezone).toBe('Africa/Kigali');
      expect(actual.buyers).toEqual([]);
    }
    const period = params.get('period') ?? 'daily';
    const bucket = new Date(day);
    if (period === 'monthly') bucket.setUTCDate(1);
    if (period === 'weekly') bucket.setUTCDate(bucket.getUTCDate() - (bucket.getUTCDay() + 6) % 7);
    const date = bucket.toISOString().slice(0, 10);
    const totals = {
      purchases: empty ? 0 : 2, views: empty ? 0 : 2,
      watch_time_seconds: empty ? null : 37, watch_time_hours: empty ? 0 : 37 / 3600,
      gross_revenue: empty ? 0 : 900, net_earnings: empty ? 0 : 731,
    };
    if (shouldFail) return route.fulfill({ status: 500, json: { error: 'test response' } });
    return route.fulfill({ json: {
      movie_id: id, period, views: 45, totals, buyers: [],
      report: { start_date: params.get('start_date'), end_date: params.get('end_date'), timezone: 'Africa/Kigali' },
      trend: empty ? [] : [{ ...totals, period_start: date, bucket_date: date }],
      watch_stats: { total_watchers: 4, completed_count: 3, completion_rate: 0.75 },
    } });
  });

  await signIn(page, 'producer');
  await page.goto(`/producer/movies/${id}`);
  const shell = page.locator('.producer-shell');
  const toggle = shell.locator('.toggle-btn');
  const analytics = page.locator('app-movie-analytics');
  const movie = page.locator('app-producer-movie-detail');
  const nav = movie.getByRole('navigation', { name: 'Movie management' });
  const opener = analytics.getByRole('button', { name: 'Advanced Analytics' });
  const dialog = page.getByRole('dialog', { name: 'Advanced Analytics' });

  await expect(movie.getByRole('heading', { level: 1 })).toHaveText(FILMS.released);
  await expect(analytics.getByRole('button', { name: /watch time.*37 sec/i })).toBeVisible();
  await expect(analytics.getByRole('button', { name: /estimated producer revenue.*731/i })).toBeVisible();
  const requestsBeforeMetricChange = reportRequests;
  await analytics.getByRole('button', { name: /watch time.*37 sec/i }).click();
  await expect(analytics.getByRole('img', { name: /Watch time/ })).toBeVisible();
  expect(reportRequests).toBe(requestsBeforeMetricChange);

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const closeSidebar = () => width <= 768 ? page.mouse.click(width - 12, 190) : toggle.click();
    if (!(await shell.getAttribute('class'))?.includes('sidebar-collapsed')) await closeSidebar();
    await nav.getByRole('button', { name: 'Details' }).click();
    const posterImage = movie.locator('app-movie-poster img');
    await expect.poll(() => posterImage.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await fits(movie.locator('.main-content'));
    if (width === 360 || width === 1366) await page.screenshot({ path: `test-results/producer-details-${width}.png` });
    await nav.getByRole('button', { name: 'Analytics' }).click();
    await fits(movie.locator('.main-content'));
    await toggle.click();
    await fits(movie.locator('.main-content'));
    if (width <= 768) await closeSidebar();
    else {
      await nav.getByRole('button', { name: 'Details' }).click();
      await fits(movie.locator('.main-content'));
      await nav.getByRole('button', { name: 'Analytics' }).click();
    }
    if (width === 360 || width === 1366) await page.screenshot({ path: `test-results/producer-analytics-${width}.png` });
    await opener.click();
    await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
    await expect(dialog.getByRole('table')).toBeVisible();
    await dialog.getByLabel('Reporting period').selectOption('custom');
    await expect(dialog.getByLabel('Start date')).toBeVisible();
    await expect(dialog.getByLabel('End date')).toBeVisible();
    await fits(dialog);
    await fits(dialog.locator('.filters'));
    if (width === 360 || width === 1366) await page.screenshot({ path: `test-results/producer-advanced-${width}.png` });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
    if (width > 768) {
      await toggle.click();
      await opener.click();
      await fits(dialog);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    }
  }

  await opener.click();
  await expect(dialog.getByLabel('Group by')).toHaveValue('monthly');
  await dialog.getByLabel('Group by').selectOption('daily');
  await expect(dialog.getByRole('heading', { name: 'Purchases · Daily' })).toBeVisible();
  await dialog.getByLabel('Group by').selectOption('weekly');
  await expect(dialog.getByRole('heading', { name: 'Purchases · Weekly' })).toBeVisible();
  const requestsBeforeChartChange = reportRequests;
  await dialog.getByRole('button', { name: 'Bar', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Bar', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByLabel('Purchases', { exact: true }).uncheck();
  await dialog.getByLabel('Watch time', { exact: true }).uncheck();
  await expect(dialog.getByText('Select a metric to display a chart.')).toBeVisible();
  expect(reportRequests).toBe(requestsBeforeChartChange);
  await dialog.getByLabel('Reporting period').selectOption('custom');
  await dialog.getByLabel('Start date').fill(end);
  await dialog.getByLabel('End date').fill(day);
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(/Choose valid dates/);
  await dialog.getByLabel('Start date').fill(day);
  await dialog.getByLabel('End date').fill(end);
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog.getByRole('table')).toBeVisible();
  const downloadEvent = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export CSV' }).click();
  expect((await downloadEvent).suggestedFilename()).toBe(`movie-${id}-analytics.csv`);
  await page.keyboard.press('Escape');

  const switcher = shell.locator('app-language-switcher');
  await switcher.locator('.trigger').click();
  await switcher.getByRole('button', { name: 'Kinyarwanda' }).click();
  await expect(analytics.getByRole('heading', { name: 'Incamake y’imikorere' })).toBeVisible();
  await expect(analytics.getByRole('img', { name: /Igihe cyo kureba/ })).toBeVisible();
  await switcher.locator('.trigger').click();
  await switcher.getByRole('button', { name: 'English' }).click();

  shouldFail = true;
  await analytics.getByLabel('Reporting period').selectOption('90d');
  await expect(analytics.getByRole('alert')).toHaveText(/Could not load this report/);
  await expect(analytics.locator('.kpis')).toHaveCount(0);
  empty = true;
  shouldFail = false;
  await analytics.getByRole('button', { name: 'Retry' }).click();
  await expect(analytics.getByText('No recorded activity in this period.')).toBeVisible();
  await expect(analytics.getByRole('button', { name: /watch time.*unavailable/i })).toBeVisible();

  await nav.getByRole('button', { name: 'Details' }).click();
  await movie.getByRole('button', { name: 'Share Trailer' }).click();
  await expect(movie.locator('.share-url-text')).toContainText(`/preview/${id}`);
});
