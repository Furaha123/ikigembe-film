import { expect, test } from '@playwright/test';
import { ACCOUNTS, signIn } from './support/session';

test('a producer can customize the profile shown to viewers', async ({ page, browser, request, baseURL }) => {
  const directory = await request.get('/api/movies/producers/');
  expect(directory.ok()).toBeTruthy();
  const { results } = await directory.json() as { results: { id: number; name: string }[] };
  const producer = results.find(({ name }) => name === ACCOUNTS.producer.name);
  expect(producer).toBeDefined();

  await signIn(page, 'producer');
  await page.goto('/producer/settings');
  await page.getByRole('link', { name: 'Public Profile' }).click();
  await expect(page).toHaveURL(/tab=public-profile/);
  const bio = page.getByRole('textbox', { name: 'Bio', exact: true });
  const name = page.getByRole('textbox', { name: 'Display name' });
  const save = page.getByRole('button', { name: 'Save Changes' });
  await expect(bio).toBeVisible();
  const original = await bio.inputValue();
  const originalName = await name.inputValue();
  expect(original.length).toBeGreaterThanOrEqual(20);

  await bio.fill('Too short');
  await save.click();
  await expect(bio).toHaveAttribute('aria-invalid', 'true');

  const updated = 'I produce independent films and documentaries in Rwanda.';
  const image = {
    name: 'portrait.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAAAI0lEQVR4nGM8vCiAgRqAiSqmMIwaRAwYDWzCYDSMCIPBF0YAFOEB1S/1MlAAAAAASUVORK5CYII=', 'base64'),
  };
  const viewerContext = await browser.newContext({ baseURL });
  const viewer = await viewerContext.newPage();
  try {
    await bio.fill(updated);
    await name.fill('Kigali Independent Films');
    await page.getByLabel('Profile picture', { exact: true }).setInputFiles(image);
    await page.getByLabel('Cover image', { exact: true }).setInputFiles(image);
    await expect(page.locator('.profile-image-preview img[src^="blob:"]')).toHaveCount(2);
    await expect(page.getByRole('link', { name: 'View public profile' })).toHaveAttribute('href', `/producers/${producer!.id}`);
    await save.click();
    await expect(page.getByText('Your public profile was saved.')).toBeVisible();
    await viewer.goto(`/producers/${producer!.id}`);
    await expect(viewer.getByRole('heading', { name: 'Kigali Independent Films', exact: true })).toBeVisible();
    await expect(viewer.getByText(updated, { exact: true })).toBeVisible();
    for (const selector of ['.pp-avatar img', '.pp-cover img']) {
      await expect(viewer.locator(selector)).toBeVisible();
      await expect.poll(() => viewer.locator(selector).evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
    }
    const profileCard = viewer.locator('app-movie-card .mc-card').first();
    await expect(profileCard).toBeVisible();
    const home = await viewerContext.newPage();
    try {
      await home.goto('/');
      const homeCard = home.locator('app-movie-carousel .swiper-initialized app-movie-card .mc-card').first();
      await expect(homeCard).toBeVisible();
      for (const width of [1280, 390]) {
        const viewport = { width, height: 850 };
        await Promise.all([viewer.setViewportSize(viewport), home.setViewportSize(viewport)]);
        await expect.poll(async () => {
          const [profile, homepage] = await Promise.all([profileCard.boundingBox(), homeCard.boundingBox()]);
          if (!profile || !homepage) return Infinity;
          return Math.max(Math.abs(profile.width - homepage.width), Math.abs(profile.height - homepage.height));
        }).toBeLessThan(1);
      }
    } finally {
      await home.close();
    }
    await profileCard.getByRole('button').focus();
    await profileCard.getByRole('button').press('Enter');
    await expect(viewer).toHaveURL(/\/movie\/\d+$/);

    await page.getByRole('link', { name: 'Billing & Payouts', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Billing & Payouts', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Account', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible();

    await page.setViewportSize({ width: 390, height: 850 });
    await page.goto('/producers');
    await page.reload();
    const producerCard = page.locator('.pl-card').filter({ hasText: 'Kigali Independent Films' });
    await producerCard.scrollIntoViewIfNeeded();
    const directoryAvatar = producerCard.locator('.pl-card-avatar img');
    await expect(directoryAvatar).toBeVisible();
    const accountMenu = page.getByRole('button', { name: 'Account menu' });
    const navbarAvatar = accountMenu.locator('img');
    await expect(navbarAvatar).toBeVisible();
    expect(await navbarAvatar.getAttribute('src')).toBe(await directoryAvatar.getAttribute('src'));
    await accountMenu.click();
    await expect(page.locator('.dropdown-user .avatar-sm img')).toBeVisible();

  } finally {
    await viewerContext.close();
    await page.goto('/producer/settings?tab=public-profile');
    await bio.fill(original);
    await name.fill(originalName);
    for (const button of ['Remove profile picture', 'Remove cover image']) {
      const remove = page.getByRole('button', { name: button });
      if (await remove.isVisible()) await remove.click();
    }
    await save.click();
    await expect(page.getByText('Your public profile was saved.')).toBeVisible();
  }
});
