import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

for (const width of [1440, 390]) {
  test(`producer billing has aligned sections and one content scrollbar at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, 'producer');
    // Exercise a populated payment table even when this spec runs by itself.
    await page.route('**/api/payments/history/', async route => {
      const response = await route.fetch();
      const data = await response.json();
      if (!data.results.length) data.results.push({
        deposit_id: 'layout-casting-payment', purpose: 'casting_announcement',
        item: 'Casting announcement: a production seeking performers in Kigali',
        amount: 5000, currency: 'RWF', status: 'Completed', created_at: '2026-10-30T10:00:00Z',
      });
      await route.fulfill({ response, json: data });
    });
    await page.goto('/producer/settings?tab=billing');
    const destination = page.locator('.payout-destination');
    await expect(destination).toBeVisible();
    await expect(page.locator('.stat-skeleton')).toHaveCount(0);
    await expect(page.locator('.ph-table tbody tr').first()).toBeVisible();

    const layout = await page.evaluate(() => {
      const content = document.querySelector('.producer-content') as HTMLElement;
      const selectors = ['.payout-destination', 'app-producer-wallet [aria-labelledby="pw-history"]',
        'app-producer-withdrawals', 'app-producer-transactions', 'app-producer-statements', '.profile-page > .card'];
      const sections = selectors.map(selector => {
        const element = document.querySelector(selector)!;
        const rect = element.getBoundingClientRect();
        return { selector, left: rect.left, width: rect.width };
      });
      const nestedScrollers = Array.from(content.querySelectorAll('*')).filter(element => {
        const style = getComputedStyle(element);
        return ['auto', 'scroll'].includes(style.overflowY) && element.scrollHeight > element.clientHeight + 1;
      }).map(element => element.tagName + '.' + element.className);
      return {
        sections, nestedScrollers,
        rootHeight: document.documentElement.scrollHeight,
        bodyHeight: document.body.scrollHeight,
        viewportHeight: window.innerHeight,
        rootOverflow: getComputedStyle(document.documentElement).overflowY,
        bodyOverflow: getComputedStyle(document.body).overflowY,
        shellBounds: document.querySelector('app-root')!.getBoundingClientRect().toJSON(),
        bodyScrollable: document.documentElement.scrollHeight > window.innerHeight + 1,
        contentScrollable: content.scrollHeight > content.clientHeight,
        horizontalOverflow: content.scrollWidth > content.clientWidth + 1,
      };
    });
    await test.info().attach('billing-layout', { body: JSON.stringify(layout, null, 2), contentType: 'application/json' });

    expect(layout.bodyScrollable, JSON.stringify(layout)).toBe(false);
    expect(layout.contentScrollable).toBe(true);
    expect(layout.nestedScrollers).toEqual([]);
    expect(layout.horizontalOverflow).toBe(false);
    for (const section of layout.sections) {
      expect(Math.abs(section.left - layout.sections[0].left), section.selector).toBeLessThanOrEqual(1);
      expect(Math.abs(section.width - layout.sections[0].width), section.selector).toBeLessThanOrEqual(1);
    }
    await page.locator('.producer-content').evaluate(element => { element.scrollTop = element.scrollHeight; });
    await expect(page.locator('.profile-page > .card')).toBeInViewport();
  });
}
