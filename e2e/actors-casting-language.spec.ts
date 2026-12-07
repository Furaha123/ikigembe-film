import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

test('casting entry points use the selected language before and after sign-in', async ({ page }) => {
  const english = 'Actors & casting';
  const kinyarwanda = "Abakinnyi n'ijonjora";
  await page.route('**/api/homepage/', route => route.fulfill({
    json: { published: true, sections: [{ key: 'actors_casting', visible: true, title: 'CMS title' }] },
  }));
  await page.goto('/');
  const landingTitle = page.locator('#home-casting-title');
  await expect(landingTitle).toHaveText(english);
  const language = page.locator('app-language-switcher');
  const trigger = language.getByRole('button', { name: /Change language.*English/ });
  await trigger.press('Enter');
  await expect(language.getByRole('button', { name: 'English', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await language.getByRole('button', { name: 'Kinyarwanda', exact: true }).click();
  await expect(language.getByRole('button', { name: /Hindura ururimi.*Kinyarwanda/ })).toBeFocused();
  await expect(landingTitle).toHaveText(kinyarwanda);

  await signIn(page, 'viewer');
  await page.goto('/actors-casting');
  await expect(page.locator('html')).toHaveAttribute('lang', 'rw');
  await expect(page.getByRole('heading', { name: kinyarwanda, level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: kinyarwanda, exact: true }).first()).toBeVisible();
  await page.getByRole('link', { name: 'Reba amatangazo yo gushaka abakinnyi', exact: true }).click();
  await expect(page).toHaveURL(/\/casting$/);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'rw');
  await expect(page.getByRole('heading', { name: 'Amatangazo yo gushaka abakinnyi', level: 1 })).toBeVisible();
});

for (const role of ['viewer', 'studio', 'admin'] as const) {
  test(`the ${role} header uses the same language dropdown on desktop and mobile`, async ({ page }) => {
    await signIn(page, role);
    const language = page.locator('app-language-switcher');

    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 850 });
      await page.goto({ viewer: '/actors-casting', studio: '/producer', admin: '/admin' }[role]);
      await expect(language).toHaveCount(1);
      const english = language.getByRole('button', { name: /Change language.*English/ });
      await english.click();
      await language.getByRole('button', { name: 'Kinyarwanda', exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'rw');
      const kinyarwanda = language.getByRole('button', { name: /Hindura ururimi.*Kinyarwanda/ });
      await kinyarwanda.click();
      await expect(language.getByRole('button', { name: 'Kinyarwanda', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await kinyarwanda.press('Escape');
      await expect(kinyarwanda).toBeFocused();
      await expect(kinyarwanda).toHaveAttribute('aria-expanded', 'false');
      await kinyarwanda.click();
      await language.getByRole('button', { name: 'English', exact: true }).click();
    }
  });
}
