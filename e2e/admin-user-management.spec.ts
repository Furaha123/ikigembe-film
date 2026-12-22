import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

test('switching directory tabs fetches each destination once without reloading the profile', async ({ page }) => {
  await signIn(page, 'admin');
  await page.goto('/admin/users');
  await expect(page.getByRole('row', { name: /Paul Producer/ })).toBeVisible();

  const requests: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (request.method() === 'GET' && ['/api/auth/me/', '/api/admin/dashboard/users/', '/api/admin/dashboard/producers/'].includes(path)) {
      requests.push(path);
    }
  });

  const producers = page.locator('app-admin-producers');
  const producer = producers.getByRole('row', { name: /Paul Producer/ });
  await page.locator('app-admin-section-tabs a[href="/admin/producers"]').click();
  await expect(producer).toBeVisible();
  await producers.getByRole('button', { name: /^Suspended/ }).click();
  await expect(producers.getByText('No producers match this filter.')).toBeVisible();
  await producers.getByRole('button', { name: /^Ready/ }).click();
  await expect(producer).toBeVisible();
  await producers.locator('app-admin-section-tabs a[href="/admin/users"]').click();
  await expect(page.locator('app-admin-users').getByRole('row', { name: /Paul Producer/ })).toBeVisible();
  expect(requests).toEqual(['/api/admin/dashboard/producers/', '/api/admin/dashboard/users/']);
});

test('staff can filter the user directory and create a platform admin', async ({ page }) => {
  await signIn(page, 'admin');
  await page.goto('/admin/users');
  const header = page.getByRole('heading', { name: /^Users/ });
  const table = page.getByRole('table');
  const create = page.getByRole('button', { name: 'Create Admin' });
  await expect(header).toContainText(/\d+/);
  await expect(table.getByRole('columnheader', { name: 'Time Joined' })).toBeVisible();
  await expect(table.getByRole('columnheader', { name: 'Auth Method' })).toBeVisible();

  await page.getByLabel('Role', { exact: true }).selectOption('Producer');
  await page.getByLabel('Auth Method', { exact: true }).selectOption('Basic');
  await page.getByLabel('Search by name or user ID').fill('Paul Producer');
  await expect(header).toContainText('1');
  await expect(table.getByRole('row', { name: /Paul Producer/ })).toBeVisible();
  await expect(table.getByRole('row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(table.getByRole('row', { name: /Ada Admin/ })).toBeVisible();

  await create.click();
  const dialog = page.getByRole('dialog', { name: 'Create Admin' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Full name')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(create).toBeFocused();

  await create.click();
  await dialog.getByLabel('Full name').fill('Directory Admin');
  await dialog.getByLabel('Email', { exact: true }).fill('e2e-directory-admin@ikigembe.test');
  await dialog.getByLabel(/Initial password/).fill('A-long-secure-87!pass');
  const submit = dialog.getByRole('button', { name: 'Create Admin' });
  await expect(submit).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Directory Admin was added as an Admin. Email verification is pending.')).toBeVisible();
  await expect(table.getByRole('row', { name: /Directory Admin.*Basic.*Admin/ })).toBeVisible();
});
