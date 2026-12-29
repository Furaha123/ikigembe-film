import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRuoAAAAASUVORK5CYII=', 'base64');

test('landing waits for configuration and aligns one sponsored banner on desktop, tablet and phone', async ({ page }) => {
  const requests: string[] = [];
  let resolveConfiguration!: () => void;
  const configuration = new Promise<void>(resolve => { resolveConfiguration = resolve; });
  await page.route('**/api/homepage/', async route => {
    await configuration;
    await route.fulfill({ json: { published: true, sections: [
      { key: 'ad_home_banner', visible: true },
      { key: 'ad_slot_duplicate', placement: 'home_banner', visible: true },
      { key: 'ad_home_hero', visible: false },
      { key: 'new_releases', visible: true },
    ] } });
  });
  await page.route('**/api/ads/?*', route => {
    requests.push(route.request().url());
    return route.fulfill({ json: [{
      id: 1, name: 'Test sponsor', placement: 'home_banner', creative_url: '/test-banner.png', target_url: '',
    }] });
  });
  await page.route('**/test-banner.png', route => route.fulfill({ body: PIXEL, contentType: 'image/png' }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const carousel = page.locator('app-movie-carousel').first();
  await expect(carousel).toBeVisible();
  expect(requests).toEqual([]);
  resolveConfiguration();
  const banner = page.locator('aside.ad-slot--banner');
  await expect(banner).toHaveCount(1);
  await expect(banner.locator('img')).toHaveClass(/ad-img--loaded/);
  for (const width of [1440, 900, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const adBox = (await banner.locator('.ad-link').boundingBox())!;
    const carouselBox = (await carousel.locator('.carousel-section').boundingBox())!;
    expect(adBox.x).toBeCloseTo(carouselBox.x + (width > 768 ? 56 : 16), 0);
    expect(adBox.y + adBox.height).toBeLessThan(carouselBox.y);
    expect(adBox.width / adBox.height).toBeCloseTo(width > 768 ? 3 : 16 / 9, 2);
    await expect(banner.locator('img')).toHaveCSS('object-fit', 'contain');
  }
  expect(requests).toHaveLength(1);
  expect(new URL(requests[0]).searchParams.get('placement')).toBe('home_banner');
});

test('viewer sees the browse banner before movie rows and discovery survives an ad failure', async ({ page }) => {
  await signIn(page, 'viewer');
  let fail = false;
  await page.route('**/api/ads/?*', route => {
    const placement = new URL(route.request().url()).searchParams.get('placement');
    if (placement !== 'browse_inline' && placement !== 'home_banner') return route.continue();
    return fail ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: [{
      id: 1, name: 'Test sponsor', placement, creative_url: '/test-banner.png', target_url: '',
    }] });
  });
  await page.route('**/test-banner.png', route => route.fulfill({ body: PIXEL, contentType: 'image/png' }));
  await page.goto('/');
  await expect(page.locator('aside.ad-slot--home_banner')).toHaveCount(1);
  await page.goto('/browse');
  const banner = page.locator('.ad-slot--browse_inline');
  const carousel = page.locator('app-movie-carousel').first();
  await expect(banner).toHaveCount(1);
  expect((await banner.boundingBox())!.y).toBeLessThan((await carousel.boundingBox())!.y);
  fail = true;
  const failedDelivery = page.waitForResponse(response => response.url().includes('placement=browse_inline') && response.status() === 503);
  await page.reload();
  await failedDelivery;
  await expect(banner).toHaveCount(0);
  await expect(carousel).toBeVisible();
});

test('the existing CMS uploads a campaign with mobile media and pauses it with a partial update', async ({ page }) => {
  await signIn(page, 'admin');
  const adEvents: string[] = [];
  page.on('request', request => {
    if (/\/api\/ads\/\d+\//.test(request.url())) adEvents.push(request.url());
  });
  await page.goto('/admin/cms/ads');
  await page.locator('button.add-btn').click();
  await page.locator('#ad-name').fill('Browser sponsor');
  await page.locator('#ad-start').fill('2026-01-01T09:00');
  await page.locator('#ad-end').fill('2090-01-01T09:00');
  await page.locator('[formcontrolname="is_draft"]').uncheck();
  await page.locator('#ad-creative').setInputFiles({ name: 'desktop.png', mimeType: 'image/png', buffer: PIXEL });
  await expect(page.locator('.banner-preview img')).toHaveCount(2);
  await page.locator('#ad-mobile').setInputFiles({ name: 'mobile.png', mimeType: 'image/png', buffer: PIXEL });
  await expect(page.locator('.banner-preview--mobile img')).toHaveAttribute('src', /^blob:/);
  const uploaded = page.waitForResponse(response => response.url().endsWith('/api/admin/dashboard/cms/ads/') &&
    response.request().method() === 'POST');
  await page.locator('.ad-editor-actions button[type="submit"]').click();
  const response = await uploaded;
  expect(response.status()).toBe(201);
  expect(await response.json()).toMatchObject({ starts_at: '2026-01-01T09:00:00+02:00', mobile_creative_url: expect.any(String) });
  const row = page.getByRole('row').filter({ hasText: 'Browser sponsor' });
  const toggle = row.getByRole('switch');
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  const patched = page.waitForRequest(request => request.url().includes('/api/admin/dashboard/cms/ads/') && request.method() === 'PATCH');
  await toggle.click();
  expect((await patched).postDataJSON()).toEqual({ is_active: false });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(adEvents).toEqual([]);
});
