import { expect, Page, test } from '@playwright/test';
import { signIn } from './support/session';

const call = {
  id: 91, producer_id: 7, producer_name: 'Aline Uwase', studio_name: 'Kigali Stories',
  title: 'A new casting project', description: 'Seeking performers for a drama production.',
  roles: [], deadline_at: '2030-12-01T12:00:00Z', status: 'published', published_at: '2026-10-01T12:00:00Z',
  payment_status: 'Completed', created_at: '', updated_at: '',
};

async function noPageOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
}

for (const width of [1440, 390]) {
  test(`applicant locations and producer filtering remain usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, 'producer');
    await page.route('**/api/marketplace/casting-calls/mine/', route => route.fulfill({ json: [call] }));
    await page.route('**/api/marketplace/casting-calls/91/applications/', route => route.fulfill({ json: [{
      id: 1, casting_call_id: 91, casting_call_title: call.title, actor_id: 9, stage_name: 'Grace Akimana',
      contact_email: 'grace@example.test', contact_phone: '0788123456', location: 'Remera', district: 'Gasabo', province: 'Kigali',
      note: 'Available for your project.', videos: [], status: 'submitted', created_at: '2026-10-01T10:00:00Z', updated_at: '',
    }] }));
    await page.goto('/producer/casting/91');
    await expect(page.locator('thead th')).toHaveCount(7);
    await expect(page.locator('.cm-location')).toContainText('Remera');
    await expect(page.locator('.cm-location')).toContainText('Gasabo, Kigali');
    await page.locator('.cm-actions button').click();
    await expect(page.locator('.cm-note')).toHaveText('Available for your project.');
    await noPageOverflow(page);
    await page.screenshot({ path: test.info().outputPath(`applicants-${width}.png`), fullPage: true });

    await page.route(/\/api\/marketplace\/casting-calls\/(\?.*)?$/, route => {
      const producer = new URL(route.request().url()).searchParams.get('producer');
      return route.fulfill({ json: {
        page: 1, total_pages: 1, total_results: 1,
        results: [{ ...call, producer_id: producer ? Number(producer) : 7 }],
        producers: [{ id: 7, name: 'Aline Uwase', studio: 'Kigali Stories' }, { id: 8, name: 'Jean Mugabo', studio: 'Studio Eight' }],
      } });
    });
    await page.goto('/casting');
    await expect(page.locator('#cc-producer option')).toHaveCount(3);
    await expect(page.locator('app-producer-identity')).toContainText('Kigali Stories');
    await page.locator('#cc-producer').selectOption('8');
    const request = page.waitForRequest(r => r.url().includes('/marketplace/casting-calls/?') && new URL(r.url()).searchParams.get('producer') === '8');
    await page.locator('.cc-filter-bar').getByRole('button', { name: 'Search', exact: true }).click();
    await request;
    await expect(page).toHaveURL(/producer=8/);
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page).not.toHaveURL(/producer=/);
    await noPageOverflow(page);
    await page.screenshot({ path: test.info().outputPath(`casting-${width}.png`), fullPage: true });
  });

  test(`withdrawal search and contract actions remain usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, 'admin');
    await page.route(/\/api\/admin\/dashboard\/withdrawals\/(\?.*)?$/, route => {
      const params = new URL(route.request().url()).searchParams;
      const found = params.get('search') !== 'no-match';
      return route.fulfill({ json: {
        page: 1, total_results: found ? 1 : 0, total_pages: found ? 1 : 0,
        status_counts: { all: found ? 1 : 0, Pending: found ? 1 : 0 },
        results: found ? [{ id: 12, producer_name: 'Aline Uwase', producer_email: 'aline@example.test', amount: 5000,
          status: 'Pending', payment_method: 'MoMo', momo_number: '0788123456', momo_provider: 'MTN', created_at: '2026-10-01T10:00:00Z' }] : [],
      } });
    });
    await page.goto('/admin/payouts?queue=withdrawals');
    await expect(page.locator('#withdrawal-search')).toBeVisible();
    await page.locator('#withdrawal-search').fill('Aline');
    await page.locator('.withdrawal-search button[type=submit]').click();
    await expect(page.locator('.table-wrap tbody')).toContainText('Aline');
    await page.locator('#withdrawal-search').fill('no-match');
    await page.locator('.withdrawal-search button[type=submit]').click();
    await expect(page.locator('.empty-state')).toBeVisible();
    await page.locator('.withdrawal-search button[type=button]').click();
    await expect(page.locator('.table-wrap tbody')).toContainText('Aline');
    await noPageOverflow(page);
    await page.screenshot({ path: test.info().outputPath(`withdrawals-${width}.png`), fullPage: true });

    await page.route('**/api/admin/dashboard/contracts/', route => route.fulfill({ json: { count: 1, contracts: [{
      id: 23, producer_id: 7, producer_name: 'Aline Uwase', producer_email: 'aline@example.test', studio_name: 'Kigali Stories',
      version: 1, status: 'active', signed_at: '2026-10-01T10:00:00Z', expires_at: '2030-12-01T12:00:00Z',
      signed_name: 'Aline Uwase', signature_method: 'id_document', has_identity_document: true, language: 'en', terms_version: 1,
    }] } }));
    await page.goto('/admin/contracts');
    const contractActions = page.locator('.row-actions-cell button[aria-haspopup="menu"]');
    await expect(contractActions).toHaveCount(1);
    await contractActions.scrollIntoViewIfNeeded();
    const aligned = await page.locator('.row-actions-cell').evaluate(el => {
      const cell = el.getBoundingClientRect();
      const button = el.querySelector('button')!.getBoundingClientRect();
      return Math.abs((button.top + button.bottom) / 2 - (cell.top + cell.bottom) / 2) < 1
        && Math.abs(cell.right - button.right - parseFloat(getComputedStyle(el).paddingRight)) < 1;
    });
    expect(aligned).toBe(true);
    await contractActions.click();
    await expect(page.locator('[role="menuitem"]:visible')).toHaveCount(3);
    await page.keyboard.press('Escape');
    await noPageOverflow(page);
    await page.screenshot({ path: test.info().outputPath(`contracts-${width}.png`), fullPage: true });

    await page.route(/\/api\/marketplace\/admin\/actor-videos\/(\?.*)?$/, route => route.fulfill({ json: { page: 1, total_pages: 0, total_results: 0, results: [] } }));
    await page.route(/\/api\/marketplace\/admin\/casting-calls\/(\?.*)?$/, route => route.fulfill({ json: {
      page: 1, total_pages: 1, total_results: 1, results: [call], producers: [{ id: 7, name: call.producer_name, studio: call.studio_name }],
    } }));
    await page.goto('/admin/marketplace');
    await page.getByRole('tab', { name: 'Casting calls', exact: true }).click();
    await expect(page.locator('#admin-casting-producer option')).toHaveCount(2);
    const producerRequest = page.waitForRequest(r => r.url().includes('/marketplace/admin/casting-calls/?') && new URL(r.url()).searchParams.get('producer') === '7');
    await page.locator('#admin-casting-producer').selectOption('7');
    await producerRequest;
    await page.locator('#admin-casting-search').fill('Dance');
    const searchRequest = page.waitForRequest(r => r.url().includes('/marketplace/admin/casting-calls/?') && new URL(r.url()).searchParams.get('search') === 'Dance');
    await page.locator('.casting-filters button[type=submit]').click();
    await searchRequest;
    await expect(page.locator('app-producer-identity')).toContainText(call.studio_name);
    await noPageOverflow(page);
    await page.screenshot({ path: test.info().outputPath(`admin-casting-${width}.png`), fullPage: true });
  });
}
