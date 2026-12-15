import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

for (const width of [1440, 390]) {
  test(`compact producer dashboard remains usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, 'producer');
    await page.goto('/producer/dashboard');
    const statusBar = page.locator('app-contract-status-widget > div');
    const agreementLink = statusBar.getByRole('link', { name: 'View signed agreement' });
    await expect(statusBar.getByText('Agreement Active')).toBeVisible();
    await expect(statusBar.getByText(/Expires in \d+ day/)).toBeVisible();
    await expect(statusBar).toHaveCSS('flex-wrap', 'wrap');
    await expect(statusBar).toHaveCSS('padding-inline-start', '12px');
    await expect(agreementLink).toHaveCSS('align-items', 'center');
    await expect(agreementLink).toHaveCSS('padding-inline-start', '12px');
    await expect(agreementLink).toHaveCSS('color', 'rgb(195, 162, 80)');
    await expect(agreementLink).toHaveCSS('border-top-width', '1px');
    const agreementBackground = await agreementLink.evaluate(link => getComputedStyle(link).backgroundColor);
    await agreementLink.hover();
    await expect(agreementLink).not.toHaveCSS('background-color', agreementBackground);
    await agreementLink.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(agreementLink).toBeFocused();
    await expect(agreementLink).toHaveCSS('outline-color', 'rgb(243, 213, 140)');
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
    await agreementLink.press('Enter');
    await expect(page).toHaveURL(/\/producer\/contracts\/signed\/\d+\?from=dashboard$/);
  });
}
