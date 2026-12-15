import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

const expiry = new Date(Date.now() + 14 * 86400_000).toISOString();
const status = {
  has_active_contract: true,
  contract_id: 1,
  latest_contract_id: 1,
  signed_at: '2025-08-01T08:00:00Z',
  expires_at: expiry,
  days_remaining: 14,
  sign_deadline: null,
};

test('agreement confirmation survives refresh and uses the current locale', async ({ page }) => {
  await signIn(page, 'producer');
  await page.setViewportSize({ width: 390, height: 850 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/contracts/status/', route => route.fulfill({ json: status }));
  await page.goto('/producer/contracts/success');
  const heading = page.getByRole('heading', { name: 'Agreement Approved' });
  await expect(heading).toBeVisible();
  await expect(page.locator('time')).toHaveAttribute('datetime', expiry);
  await expect(page.getByText('Your agreement expires soon.')).toBeVisible();
  const dashboard = page.getByRole('link', { name: 'Return to Dashboard' });
  await dashboard.focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'View My Movies' })).toHaveCSS('outline-color', 'rgb(243, 213, 140)');
  await page.screenshot({ path: test.info().outputPath('agreement-approved-mobile.png'), fullPage: true });
  await page.reload();
  await expect(heading).toBeVisible();
  await page.evaluate(() => localStorage.setItem('ikigembe_lang', 'rw'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'rw');
  const formatted = await page.evaluate(date => new Intl.DateTimeFormat(
    'rw-RW', { timeZone: 'Africa/Kigali', day: 'numeric', month: 'long', year: 'numeric' },
  ).format(new Date(date)), expiry);
  await expect(page.locator('time')).toHaveText(formatted);
});

test('direct navigation shows loading, expired and error without approval', async ({ page }) => {
  await signIn(page, 'producer');
  let releaseStatus!: () => void;
  const hold = new Promise<void>(resolve => { releaseStatus = resolve; });
  await page.route('**/api/contracts/status/', async route => {
    await hold;
    await route.fulfill({ json: { ...status, has_active_contract: false, expires_at: null } });
  });
  await page.route('**/api/contracts/1/', route => route.fulfill({
    json: { status: 'expired', effective_until: '2025-08-01T08:00:00Z' },
  }));
  await page.goto('/producer/contracts/success');
  await expect(page.getByRole('heading', { name: 'Checking agreement status…' })).toBeVisible();
  releaseStatus();
  await expect(page.getByRole('heading', { name: 'Agreement Expired' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Agreement Approved' })).toHaveCount(0);
  await page.unroute('**/api/contracts/status/');
  await page.route('**/api/contracts/status/', route => route.fulfill({ status: 503, json: {} }));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Agreement status is unavailable.' })).toBeVisible();
});
