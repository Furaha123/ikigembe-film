import { Page, expect, test } from '@playwright/test';
import { payWithMobileMoney, signIn } from './support/session';

/** A deadline two weeks ahead, in the datetime-local format. */
function futureDeadline(): string {
  const d = new Date(Date.now() + 14 * 24 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T18:00`;
}

/** Writes a call in the wizard up to the review step. */
async function writeCall(page: Page): Promise<string> {
  await page.goto('/producer/casting/new');
  await page.locator('#cw-deadline').fill(futureDeadline());
  await page.locator('#cw-poster').setInputFiles({
    name: 'casting-poster.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4vCgAAAPhAbboSSm9AAAAAElFTkSuQmCC', 'base64'),
  });
  const created = page.waitForResponse(response =>
    response.request().method() === 'POST' && /\/casting-calls\/$/.test(new URL(response.url()).pathname));
  await page.getByRole('button', { name: 'Review your casting' }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  // The wizard uploads when entering review; verify that saved public image renders.
  await expect(page.locator('.mk-casting-poster')).toHaveAttribute('src', /\/api\/e2e-media\/public\//);
  await expect(page.locator('.mk-casting-poster')).toHaveJSProperty('naturalWidth', 1);
  return (await response.json()).reference;
}

test('without the Full plan a casting call is published as soon as its per-call fee is paid', async ({ browser }) => {
  // 1. Producer (no plan) writes the call and pays the per-call fee.
  const producer = await browser.newPage();
  await signIn(producer, 'producer');
  const reference = await writeCall(producer);

  await expect(producer.locator('.mk-price')).toContainText('5,000');
  await producer.getByRole('button', { name: 'Pay & publish' }).click();
  await payWithMobileMoney(producer);

  // Paid → published straight away; nothing waits for an admin.
  await expect(producer.getByText('Published').first()).toBeVisible({ timeout: 30_000 });

  await producer.goto('/producer/casting');
  const castingCard = producer.locator('article.casting-card', { hasText: reference });
  await castingCard.getByRole('link', { name: /View full poster/ }).click();
  await expect(castingCard.getByRole('dialog')).toBeVisible();
  await producer.keyboard.press('Escape');
  await castingCard.getByRole('link', { name: 'View applications' }).click();
  await expect(producer).toHaveURL(/\/producer\/applications\?call=\d+/);
  await expect(producer.locator('.app-call')).toContainText(reference);
  await producer.reload();
  await expect(producer.locator('.app-call')).toContainText(reference);

  // 2. Viewers see it right away.
  const viewer = await browser.newPage();
  await signIn(viewer, 'viewer');
  await viewer.goto('/casting');
  await expect(viewer.getByRole('heading', { name: 'Casting calls' })).toBeVisible();
  const card = viewer.locator('article.cc-card', { hasText: reference });
  await expect(card).toBeVisible();
  await expect(card.locator('.cc-status')).toHaveText('Open');

  // 3. Admins can't approve or reject — only take a call down afterwards.
  const admin = await browser.newPage();
  await signIn(admin, 'admin');
  await admin.goto('/admin/marketplace');
  await admin.getByRole('tab', { name: 'Casting calls' }).click();
  const row = admin.locator('tr', { hasText: reference });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: /Actions for/ }).click();
  await expect(row.getByRole('menuitem', { name: 'Remove' })).toBeVisible();
  await expect(row.getByRole('menuitem', { name: /Approve/ })).toHaveCount(0);
});

test('with the Full plan a casting call is published with no payment', async ({ browser }) => {
  const studio = await browser.newPage();
  await signIn(studio, 'studio');
  const reference = await writeCall(studio);

  await expect(studio.getByText('Included in your Full plan')).toBeVisible();
  await expect(studio.locator('.mk-price')).toHaveCount(0);
  await studio.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(studio.getByText('Published').first()).toBeVisible({ timeout: 30_000 });

  const viewer = await browser.newPage();
  await signIn(viewer, 'viewer');
  await viewer.goto('/casting');
  await expect(viewer.locator('article.cc-card', { hasText: reference })).toBeVisible();
});
