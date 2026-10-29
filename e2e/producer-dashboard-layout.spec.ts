import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

for (const width of [1440, 390]) {
  test(`compact producer dashboard remains usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, 'producer');
    await page.goto('/producer/dashboard');
    await expect(page.locator('.balance-amount')).toBeVisible();
    await expect(page.locator('.kpi-card')).toHaveCount(3);
    await expect(page.locator('.trend-chart-body canvas')).toBeVisible();
    await expect(page.locator('.earnings-chart-body canvas')).toBeVisible();
    const layout = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const content = document.querySelector('.producer-content')!;
      return {
        balanceHeight: rect('.balance-hero').height,
        metricHeights: Array.from(document.querySelectorAll('.kpi-card'), el => el.getBoundingClientRect().height),
        chartsAligned: Math.abs(rect('.chart-card').top - rect('.earnings-card').top) < 1,
        horizontalOverflow: content.scrollWidth > content.clientWidth + 1,
      };
    });
    expect(layout.horizontalOverflow).toBe(false);
    expect(layout.balanceHeight).toBeLessThan(width > 1000 ? 190 : 260);
    expect(layout.metricHeights.every(height => height < 150)).toBe(true);
    if (width > 1100) expect(layout.chartsAligned).toBe(true);
    await page.locator('.kpi-card').nth(2).click();
    await expect(page.locator('.kpi-card').nth(2)).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.custom-date-picker summary').click();
    await expect(page.locator('.custom-range input').first()).toBeVisible();
    await page.locator('.custom-date-picker summary').click();
    await page.screenshot({ path: test.info().outputPath(`dashboard-${width}.png`), fullPage: true });
  });
}
