import { expect, test } from '@playwright/test';
import { ACCOUNTS, signIn } from './support/session';

test('admin access shows protected accounts and saves and audits delegated groups', async ({ page }, testInfo) => {
  await signIn(page, 'admin');
  await page.goto('/admin/access');
  await expect(page.getByRole('heading', { name: 'Admin Access Management' })).toBeVisible();

  const lookup = page.getByRole('textbox', { name: 'Find an admin account' });
  const submitLookup = page.getByRole('button', { name: 'Look up account' });
  await lookup.fill('99999999');
  await submitLookup.click();
  await expect(page.getByText(/No account found/)).toBeVisible();
  await lookup.fill('no-such-admin@ikigembe.test');
  await lookup.press('Enter');
  await expect(page.getByText('No admin accounts match your search.')).toBeVisible();

  const create = page.getByRole('button', { name: 'Create admin account' });
  await create.click();
  const dialog = page.getByRole('dialog', { name: 'Create Admin' });
  await expect(dialog.getByLabel('Full name')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(create).toBeFocused();

  await create.click();
  const email = 'e2e-access-admin@ikigembe.test';
  await dialog.getByLabel('Full name').focus();
  await dialog.getByLabel('Email', { exact: true }).focus();
  await dialog.getByLabel(/Initial password/).focus();
  await expect(dialog.getByRole('button', { name: 'Create Admin', exact: true })).toBeDisabled();
  await expect(dialog.getByLabel('Full name')).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByLabel('Email', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await dialog.getByLabel('Full name').fill('Delegated Admin');
  await dialog.getByLabel('Email', { exact: true }).fill(email);
  await dialog.getByLabel(/Initial password/).fill('A-long-secure-87!pass');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Create Admin', exact: true }).click();
  await expect(dialog).toBeHidden();
  const permissions = page.getByRole('region', { name: 'Permission groups' });
  const overview = page.getByRole('region', { name: 'Account overview' });
  await expect(overview.getByText(email, { exact: true })).toBeVisible();
  await expect(overview.getByText('Delegated Admin', { exact: true })).toBeVisible();
  await expect(overview.getByText('Active', { exact: true })).toBeVisible();
  await expect(overview.getByText('Account created', { exact: true })).toBeVisible();
  await expect(overview.getByText('Verification pending', { exact: true })).toBeVisible();
  const match = page.getByRole('button', { name: `Delegated Admin ${email}` });
  await lookup.fill('Delegated Admin');
  await expect(match).toBeVisible();
  await lookup.fill(email.toUpperCase());
  await lookup.press('Enter');
  await expect(match).toBeVisible();
  await match.focus();
  await page.keyboard.press('Enter');
  await expect(overview).toBeFocused();
  await expect(overview.getByText(email, { exact: true })).toBeVisible();
  await expect(lookup).toHaveValue(email);

  const finance = page.getByRole('checkbox', { name: 'Finance Reviewer' });
  const payout = page.getByRole('checkbox', { name: 'Payout Approver' });
  const save = page.getByRole('button', { name: 'Save changes', exact: true });
  const confirmation = page.getByRole('dialog', { name: 'Review permission changes' });
  const confirmSave = confirmation.getByRole('button', { name: 'Confirm changes' });
  await expect(finance).not.toBeChecked();
  await expect(save).toBeDisabled();
  await finance.focus();
  await page.keyboard.press('Space');
  await expect(save).toBeEnabled();
  await expect(save).toHaveCSS('background-color', 'rgb(195, 162, 80)');
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  page.once('dialog', prompt => prompt.dismiss());
  await overview.getByRole('button', { name: 'Clear selection' }).click();
  await expect(finance).toBeChecked();
  page.once('dialog', prompt => prompt.dismiss());
  await overview.getByRole('link', { name: 'View audit log' }).click();
  await expect(page).toHaveURL(/\/admin\/access/);
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await expect(finance).not.toBeChecked();
  await expect(save).toBeDisabled();
  await finance.check();
  await page.getByText('Approve withdrawal requests and view financial records.', { exact: true }).click();
  await expect(payout).toBeChecked();
  await save.click();
  await expect(confirmation.getByText('Groups to add')).toBeVisible();
  await expect(confirmation.getByText('Payout Approver')).toBeVisible();
  const failedSave = '**/api/admin/dashboard/users/*/authorization/';
  await page.route(failedSave, async route => {
    if (route.request().method() === 'PUT') {
      await route.fulfill({ status: 500, json: { error: 'Could not save this change.' } });
    } else {
      await route.continue();
    }
  });
  await confirmSave.click();
  await expect(permissions.getByRole('alert')).toContainText('Could not save this change.');
  await expect(finance).toBeChecked();
  await expect(payout).toBeChecked();
  await expect(save).toBeEnabled();
  await page.unroute(failedSave);
  await save.click();
  await confirmSave.click();
  await expect(page.getByText('Permission groups saved.')).toBeVisible();
  await expect(overview.getByText('Finance Reviewer, Payout Approver', { exact: true })).toBeVisible();
  for (const permission of ['users.approve_withdrawal', 'users.review_withdrawal', 'users.view_finance']) {
    await expect(overview.getByText(new RegExp(permission.replace('.', '\\.')))).toBeVisible();
  }
  await expect(save).toBeDisabled();

  await page.getByRole('link', { name: 'View audit log' }).click();
  await expect(page).toHaveURL(/\/admin\/audit-log/);
  const target = new URL(page.url()).searchParams.get('target');
  expect(target).toMatch(/^\d+$/);
  const auditRow = page.getByRole('row').filter({ hasText: email })
    .filter({ hasText: 'Update Admin Permission Groups' });
  await expect(auditRow).toBeVisible();
  await auditRow.getByRole('button').click();
  await expect(auditRow).toContainText('Previous groups');
  await expect(auditRow).toContainText('Payout Approver');
  await expect(auditRow).toContainText('Applied');

  await page.goto(`/admin/access?id=${target}`);
  await expect(finance).toBeChecked();
  await expect(payout).toBeChecked();
  await expect(save).toBeDisabled();

  const me = await page.request.post('/api/auth/token/refresh/');
  expect(me.ok()).toBeTruthy();
  const { access } = await me.json() as { access: string };
  const headers = { Authorization: `Bearer ${access}` };

  await finance.uncheck();
  const update = await page.request.put(`/api/admin/dashboard/users/${target}/authorization/`, {
    headers,
    data: { groups: ['Finance Reviewer'], expected_groups: ['Finance Reviewer', 'Payout Approver'] },
  });
  expect(update.ok()).toBeTruthy();
  await save.click();
  await expect(confirmation.getByText('Groups to remove')).toBeVisible();
  await confirmSave.click();
  await expect(permissions.getByRole('alert')).toContainText('Another administrator updated these groups');
  await expect(finance).not.toBeChecked();
  await expect(payout).toBeChecked();
  await expect(save).toBeEnabled();
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await expect(finance).toBeChecked();
  await expect(payout).not.toBeChecked();
  await expect(save).toBeDisabled();

  await page.screenshot({ path: testInfo.outputPath('admin-access-desktop.png') });
  for (const width of [768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.reload();
    await expect(save).toBeVisible();
    await expect(finance).toBeChecked();
    expect(await permissions.evaluate(panel => panel.scrollWidth <= panel.clientWidth + 1)).toBe(true);
  }
  await page.screenshot({ path: testInfo.outputPath('admin-access-mobile.png') });
  await overview.getByRole('button', { name: 'Clear selection' }).click();
  await expect(overview).toHaveCount(0);
  await expect(lookup).toBeFocused();

  const profile = await page.request.get('/api/auth/me/', { headers });
  expect(profile.ok()).toBeTruthy();
  const { id } = await profile.json() as { id: number };
  await page.goto(`/admin/access?id=${id}`);
  await expect(page.getByText(ACCOUNTS.admin.email, { exact: false })).toBeVisible();
  await expect(page.getByText('Superuser', { exact: true })).toBeVisible();
  await expect(page.getByText(/You can view your own groups here/)).toBeVisible();
  await expect(save).toHaveCount(0);
});
