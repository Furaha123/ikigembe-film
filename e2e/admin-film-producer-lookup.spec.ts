import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

test('Add Film loads producer identities without financial reports', async ({ page }) => {
  await signIn(page, 'admin');
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/api/admin/dashboard/producers/')) requests.push(request.url());
  });
  const lookup = page.waitForResponse(response => response.url().includes('/admin/dashboard/producers/?lookup=1'));
  await page.goto('/admin/movies/create');
  const response = await lookup;
  expect(response.ok()).toBe(true);
  const producers = await response.json() as { id: number; name: string; studio_name: string }[];
  expect(producers.length).toBeGreaterThan(0);
  expect(Object.keys(producers[0]).sort()).toEqual(['id', 'name', 'studio_name']);
  const picker = page.locator('#f-producer');
  await expect(picker.locator('option')).toHaveCount(producers.length + 1);
  await picker.selectOption(String(producers[0].id));
  await expect(picker).toHaveValue(String(producers[0].id));
  expect(requests).toHaveLength(1);
  expect(new URL(requests[0]).searchParams.get('lookup')).toBe('1');
});
