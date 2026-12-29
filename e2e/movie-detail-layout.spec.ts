import { expect, test } from '@playwright/test';

test('movie details and recommendations fit without horizontal scrolling', async ({ page }) => {
  const title = 'Backstage ' + 'LongTitle'.repeat(20);
  const film = (id: number) => ({
    id,
    title,
    overview: 'Film synopsis',
    cast: ['LongCastName'.repeat(20)],
    producer: 'LongProducerName'.repeat(20),
    producer_profile: { id: 99 },
    release_date: '2024-01-01',
    price: 1000,
  });

  await page.route(/\/api\/movies\/(22|30)\/$/, route =>
    route.fulfill({ json: film(Number(new URL(route.request().url()).pathname.split('/').at(-2))) }));
  await page.route('**/api/movies/*/related/', route =>
    route.fulfill({ json: { results: Array.from({ length: 6 }, (_, i) => film(30 + i)) } }));
  await page.route(/\/api\/movies\/producers\/99\//, route =>
    route.fulfill({ json: { results: Array.from({ length: 8 }, (_, i) => film(40 + i)) } }));

  await page.goto('/movie/22');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(page.locator('.similar-card')).toHaveCount(6);
  await expect(page.locator('.mf-card')).toHaveCount(8);

  for (const width of [320, 390, 768, 1024, 1100, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('.similar-grid, .more-from-grid')]
        .every(element => element.scrollWidth <= element.clientWidth)
    ), { message: `Horizontal overflow at ${width}px` }).toBe(true);
  }

  await page.locator('.similar-card').first().click();
  await expect(page).toHaveURL(/\/movie\/30$/);
});
