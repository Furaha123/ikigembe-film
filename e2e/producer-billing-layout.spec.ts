import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

for (const width of [1440, 390]) {
  test(`producer billing has aligned sections and one content scrollbar at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, 'producer');
    await page.goto('/producer/settings?tab=billing');
    const destination = page.locator('.payout-destination');
    await expect(destination).toBeVisible();
    await expect(page.locator('.stat-skeleton')).toHaveCount(0);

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
        bodyScrollable: document.documentElement.scrollHeight > window.innerHeight + 1,
        contentScrollable: content.scrollHeight > content.clientHeight,
        horizontalOverflow: content.scrollWidth > content.clientWidth + 1,
      };
    });

    expect(layout.bodyScrollable).toBe(false);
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
