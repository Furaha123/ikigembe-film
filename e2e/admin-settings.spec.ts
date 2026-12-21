import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

const scenarios = [
  {
    path: '/admin/platform-settings',
    endpoint: '**/api/admin/dashboard/platform-settings/',
    fields: {
      default_film_price: 1500, single_view_window_hours: 48, tax_rate_percent: null,
      payout_minimum: 5000, payout_day: 15,
    },
    pair: ['#ps-min', '#ps-day'],
    success: 'Settings saved.',
  },
  {
    path: '/admin/marketplace-settings',
    endpoint: '**/api/marketplace/admin/settings/',
    fields: {
      actor_membership_fee: 12000, producer_full_plan_fee: 50000, producer_view_plan_fee: 30000,
      casting_announcement_fee: 2000, talent_video_max_mb: 500, talent_video_max_seconds: 120,
    },
    pair: ['#fee-full', '#fee-view'],
    success: 'Settings saved. New prices apply within 5 minutes.',
  },
] as const;

for (const scenario of scenarios) {
  test(`settings layout and save feedback at ${scenario.path}`, async ({ page }, testInfo) => {
    await signIn(page, 'admin');
    const platform = scenario.path === '/admin/platform-settings';
    const environment = {
      enforce_single_device_view: true, payment_gateway: 'pawapay', payment_demo_mode: true,
      payout_provider: 'manual', default_producer_percent: 70,
    };
    const response = (values: Record<string, number | null>) => {
      const settings = { ...values, updated_at: '2026-12-10T10:00:00Z', updated_by: 'admin@example.com' };
      return platform ? { settings, environment } : settings;
    };
    let loads = 0;
    let saves = 0;
    await page.route(scenario.endpoint, async route => {
      if (route.request().method() === 'GET') {
        if (++loads === 1) {
          await expect(page.getByRole('status').filter({ hasText: 'Loading settings' })).toBeVisible();
          await route.fulfill({ status: 503, json: {} });
        } else {
          await route.fulfill({ json: response(scenario.fields) });
        }
        return;
      }
      const payload = route.request().postDataJSON();
      const [firstKey] = Object.keys(scenario.fields);
      expect(payload).toEqual({ ...scenario.fields, [firstKey]: 1800 });
      if (++saves === 1) {
        await expect(page.getByRole('button', { name: 'Saving…' })).toBeDisabled();
        await expect(page.locator('fieldset input').first()).toBeDisabled();
        await route.fulfill({ status: 503, json: { error: 'Save temporarily unavailable.' } });
      } else {
        await route.fulfill({ json: response(payload) });
      }
    });
    await page.goto(scenario.path);
    await page.getByRole('button', { name: 'Retry' }).click();

    for (const [field, value] of Object.entries(scenario.fields)) {
      await expect(page.locator(`[formControlName="${field}"]`)).toHaveValue(value === null ? '' : String(value));
    }
    const panel = page.getByRole('region', { name: 'Deployment switches' });
    if (platform) {
      await expect(panel.getByText('Enabled', { exact: true })).toBeVisible();
      await expect(panel.getByText('Demo', { exact: true })).toBeVisible();
      await expect(panel.getByText('70% producer', { exact: false })).toBeVisible();
      await expect(panel.locator('input, button, select, textarea')).toHaveCount(0);
    } else {
      const info = page.getByRole('button', { name: /about Producer plans/i });
      await info.focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('#marketplace-sectionProducerPlans-info')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('#marketplace-sectionProducerPlans-info')).toBeHidden();
    }

    for (const width of [1440, 820, 390]) {
      await page.setViewportSize({ width, height: 900 });
      if (width === 390) {
        await page.keyboard.press('Escape');
        await expect(page.locator('button[aria-controls="admin-sidebar"]')).toHaveAttribute('aria-expanded', 'false');
      }
      const [first, second] = await Promise.all(scenario.pair.map(id => page.locator(id).boundingBox()));
      expect(first).not.toBeNull();
      expect(second).not.toBeNull();
      if (width === 1440) {
        expect(first!.y).toBe(second!.y);
        expect(first!.width).toBeLessThan(300);
      } else {
        expect(second!.y).toBeGreaterThan(first!.y);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      expect(overflow).toBe(false);
      await page.screenshot({
        path: testInfo.outputPath(`settings-${width}.png`),
        fullPage: true,
        animations: 'disabled',
      });
    }

    const first = page.locator('fieldset input').first();
    const save = page.getByRole('button', { name: 'Save changes' });
    await expect(save).toBeDisabled();
    await first.fill('0');
    await expect(first).toHaveAttribute('aria-invalid', 'true');
    await expect(save).toBeDisabled();
    await first.fill(String(Object.values(scenario.fields)[0]));
    await expect(save).toBeDisabled();
    await first.fill('1800');
    await save.click();
    await expect(page.locator('.toast').filter({ hasText: 'Save temporarily unavailable.' })).toBeVisible();
    await expect(first).toHaveValue('1800');
    await save.click();
    await expect(page.locator('.toast').filter({ hasText: scenario.success })).toBeVisible();
    await expect(save).toBeDisabled();
    expect(saves).toBe(2);

    // Verify the same form against the seeded API and restore its editable values.
    await page.unroute(scenario.endpoint);
    const endpointPath = scenario.endpoint.slice(2);
    const loaded = page.waitForResponse(res => new URL(res.url()).pathname === endpointPath
      && res.request().method() === 'GET');
    await page.reload();
    const result = await loaded;
    expect(result.ok()).toBeTruthy();
    const body = await result.json();
    const values = platform ? body.settings : body;
    const original = Object.fromEntries(Object.keys(scenario.fields).map(key => [key, values[key]]));
    const authorization = await result.request().headerValue('authorization');
    expect(authorization).toBeTruthy();

    try {
      const originalFirst = Number(Object.values(original)[0]);
      const changed = { ...scenario.fields, [Object.keys(scenario.fields)[0]]: originalFirst === 1800 ? 1801 : 1800 };
      for (const [key, value] of Object.entries(changed)) {
        await page.locator(`[formControlName="${key}"]`).fill(value === null ? '' : String(value));
      }
      const saved = page.waitForResponse(res => new URL(res.url()).pathname === endpointPath
        && res.request().method() === 'PUT');
      await save.click();
      expect((await saved).ok()).toBeTruthy();
      await expect(save).toBeDisabled();
      await page.reload();
      for (const [key, value] of Object.entries(changed)) {
        await expect(page.locator(`[formControlName="${key}"]`)).toHaveValue(value === null ? '' : String(value));
      }
    } finally {
      const restored = await page.request.put(endpointPath, {
        data: original,
        headers: { authorization: authorization! },
      });
      expect(restored.ok()).toBeTruthy();
    }
  });
}
