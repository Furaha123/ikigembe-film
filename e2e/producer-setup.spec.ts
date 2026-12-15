import { expect, test } from '@playwright/test';
import { ACCOUNTS, signIn } from './support/session';

const SETUP_BANNER = 'Finish setting up your producer account';
const PORTRAIT = {
  name: 'portrait.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAAAI0lEQVR4nGM8vCiAgRqAiSqmMIwaRAwYDWzCYDSMCIPBF0YAFOEB1S/1MlAAAAAASUVORK5CYII=', 'base64'),
};

/** A minimal PDF: the API identifies the document by its header, not its name. */
const PASSPORT_PDF = {
  name: 'passport.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n'),
};

test('a viewer becomes a producer, completes the profile once, signs the agreement and can upload', async ({
  page,
}) => {
  await signIn(page, 'maker');

  // 1. Become Producer: no admin approval step.
  await page.goto('/profile');
  await expect(page.getByRole('main').getByRole('button', { name: 'Become Producer' })).toHaveCount(0);
  await page.locator('app-header').getByRole('button', { name: 'Become Producer' }).click();
  await page.getByRole('dialog', { name: 'Become Producer' }).getByRole('button', { name: 'Confirm' }).click();
  await expect(page).toHaveURL(/\/producer\/onboarding/);

  // 2. The profile can't be skipped and needs every required field.
  await expect(page.getByText('Skip setup for now')).toHaveCount(0);
  await page.locator('#ob-country').selectOption('Rwanda');
  await page.locator('#ob-exp').selectOption('intermediate');
  await page
    .locator('#ob-bio')
    .fill('Documentary maker from Huye telling stories about rural Rwanda.');
  await page.setViewportSize({ width: 390, height: 850 });
  await expect(page.getByText('Optional. This photo appears on your public producer profile.')).toBeVisible();
  const picker = page.locator('input[type=file]');
  await picker.setInputFiles({ ...PORTRAIT, buffer: Buffer.from('invalid PNG') });
  const finish = page.getByRole('button', { name: 'Complete Setup' });
  await finish.click();
  await expect(page.getByText('Choose a valid still JPEG, PNG, or WebP image up to 8 MB and 25 megapixels.')).toBeVisible();
  await expect(page.locator('#ob-country')).toHaveValue('Rwanda');
  await expect(page.getByText('portrait.png', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove selected photo' }).click();
  await expect(page.getByRole('button', { name: 'Choose photo' })).toBeVisible();
  await picker.setInputFiles(PORTRAIT);
  await expect(page.locator('.avatar-preview img')).toBeVisible();
  await finish.click();

  // 3. Straight on to the agreement. Before signing, upload stays closed.
  await expect(page).toHaveURL(/\/producer\/contracts\/start/);
  await page.goto('/producers');
  const accountMenu = page.getByRole('button', { name: 'Account menu' });
  const navbarPhoto = accountMenu.locator('img');
  await expect(navbarPhoto).toHaveAttribute('src', /\/producers\/avatars\//);
  const savedUrl = await navbarPhoto.getAttribute('src');
  expect(savedUrl).toBeTruthy();
  await page.reload();
  await expect(navbarPhoto).toHaveAttribute('src', savedUrl!);
  await expect.poll(() => navbarPhoto.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await accountMenu.click();
  await expect(page.locator('.dropdown-user .avatar-sm img')).toHaveAttribute('src', savedUrl!);
  await expect(page.locator('.pl-card').filter({ hasText: ACCOUNTS.maker.name })).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto('/producer/dashboard');
  await expect(page.getByText(SETUP_BANNER)).toBeVisible();
  await expect(page.locator('a.topbar-upload-btn')).toHaveCount(0);
  await page.goto('/producer/upload');
  await expect(page).toHaveURL(/\/producer\/dashboard/);

  // 4. Sign: welcome → language → review (scroll to the end) → accept (ID document, name, consent).
  await page.getByRole('link', { name: 'Sign the agreement' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/contracts\/language/);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/contracts\/review/);
  await page.locator('.agreement-scroll').evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    el.dispatchEvent(new Event('scroll'));
  });
  await page.getByRole('button', { name: /I've Read This/ }).click();
  await expect(page).toHaveURL(/\/contracts\/accept/);

  const accept = page.getByRole('button', { name: /Accept & Continue/ });
  await page.getByRole('radio', { name: 'Passport' }).check();
  await page.locator('#signed-name').fill(ACCOUNTS.maker.name);
  await page.locator('label.checkbox-row input[type=checkbox]').check();
  await expect(accept).toBeDisabled(); // the ID document is required
  await page.locator('#id-document').setInputFiles(PASSPORT_PDF);
  await expect(page.locator('.file-card')).toContainText('passport.pdf');
  await page.locator('#signed-name').fill('Someone Else');
  await expect(accept).toBeDisabled(); // the name must match the account
  await page.locator('#signed-name').fill(ACCOUNTS.maker.name);
  await expect(accept).toBeEnabled();
  await accept.click();
  await expect(
    page.getByRole('heading', { name: 'Agreement Approved' }),
  ).toBeVisible({ timeout: 30_000 });

  await expect(page.locator('app-contract-success time')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 850 });
  await page.screenshot({ path: test.info().outputPath('agreement-after-active.png'), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 850 });

  // 5. Setup is done: the banner is gone and upload is open, without reloading.
  await page.getByRole('link', { name: 'Return to Dashboard' }).click();
  await expect(page.getByText(SETUP_BANNER)).toHaveCount(0);
  await page.getByRole('link', { name: 'View signed agreement' }).click();
  await expect(page).toHaveURL(/\/producer\/contracts\/signed\/\d+/);
  const agreement = page.getByRole('article', { name: 'Producer Distribution Agreement' });
  await expect(agreement.getByText(ACCOUNTS.maker.name, { exact: true })).toBeVisible();
  await expect(agreement.getByText('Original signing language')).toBeVisible();
  await expect(agreement.getByText('English', { exact: true })).toBeVisible();
  await expect(agreement.getByRole('heading', { name: '3. Revenue Sharing' })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.producer-topbar')).toBeHidden();
  await expect(agreement.getByRole('heading', { name: '7. Renewal Terms' })).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('link', { name: 'Back to dashboard' }).click();

  // Add a legacy entry to the live history response to exercise in-reader version switching.
  const legacy = { id: 99999, version: 1, status: 'expired', signed_at: '2020-09-01T08:00:00Z' };
  await page.route('**/api/contracts/', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: [...await response.json(), legacy] });
  });
  await page.route(`**/api/contracts/${legacy.id}/`, route => route.fulfill({
    json: {
      ...legacy,
      signed_name: ACCOUNTS.maker.name,
      signing_language: '',
      effective_from: legacy.signed_at,
      effective_until: '2022-09-01T08:00:00Z',
      terms_version: null,
      body_available: false,
      agreement: null,
    },
  }));
  await page.goto('/producer/contracts');
  const currentAgreement = page.getByRole('region', { name: 'Current agreement' });
  const signedAgreements = page.getByRole('region', { name: 'Signed agreements' });
  await expect(signedAgreements.getByRole('link', { name: /View signed agreement/ })).toHaveCount(1);
  await expect(signedAgreements.getByText('Expired', { exact: true })).toBeVisible();
  await currentAgreement.getByRole('link', { name: 'View signed agreement' }).click();
  await expect(agreement).toBeVisible();
  const selector = page.getByLabel('Agreement version', { exact: true });
  const activeId = await selector.inputValue();
  await selector.selectOption(String(legacy.id));
  await expect(page).toHaveURL(new RegExp(`/producer/contracts/signed/${legacy.id}$`));
  await expect(page.getByRole('heading', { name: 'Original signed text unavailable' })).toBeVisible();
  await expect(page.getByRole('article').getByText(ACCOUNTS.maker.name, { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '3. Revenue Sharing' })).toHaveCount(0);
  await selector.selectOption(activeId);
  await expect(agreement).toBeVisible();
  await page.getByRole('link', { name: 'Back to contracts' }).click();
  await expect(page).toHaveURL(/\/producer\/contracts$/);
  await page.locator('a.topbar-upload-btn').click();
  await expect(page).toHaveURL(/\/producer\/upload/);
});
