import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

for (const width of [1440, 390]) {
  test(`delete draft confirmation is centered and keyboard accessible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await signIn(page, 'producer');
    await page.route('**/api/marketplace/casting-calls/mine/', route => route.fulfill({ json: [{
      id: 91, title: 'Draft casting project', description: 'An unpublished casting draft.',
      roles: [], deadline_at: '2030-12-01T12:00:00Z', status: 'draft',
      payment_status: null, published_at: null, created_at: '', updated_at: '',
    }] }));
    await page.goto('/producer/casting');
    const trigger = page.getByRole('button', { name: /Actions for/ });
    await trigger.click();
    await page.getByRole('menuitem', { name: 'Delete draft', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete this draft?' });
    await expect(dialog).toBeVisible();
    const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
    await expect(cancel).toBeFocused();
    const box = await dialog.locator('.casting-confirm').boundingBox();
    expect(box).not.toBeNull();
    expect(Math.abs(box!.x + box!.width / 2 - width / 2)).toBeLessThan(1);
    expect(Math.abs(box!.y + box!.height / 2 - 400)).toBeLessThan(1);
    expect(box!.x).toBeGreaterThanOrEqual(16);
    expect(box!.y).toBeGreaterThanOrEqual(16);
    await expect(dialog.locator('.casting-confirm__delete')).toHaveCSS('background-color', 'rgb(220, 38, 38)');
    await page.screenshot({ path: test.info().outputPath(`delete-draft-${width}.png`) });
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await trigger.click();
    await page.getByRole('menuitem', { name: 'Delete draft', exact: true }).click();
    await cancel.click();
    await expect(dialog).not.toBeVisible();
    await expect(page.getByRole('heading', { name: 'Draft casting project' })).toBeVisible();
    await page.route('**/api/marketplace/casting-calls/91/', route => route.fulfill({ status: 204 }));
    await trigger.click();
    await page.getByRole('menuitem', { name: 'Delete draft', exact: true }).click();
    await dialog.getByRole('button', { name: 'Delete draft', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    const toast = page.locator('.toast');
    await expect(toast).toHaveText('Casting draft deleted.');
    await expect(page.locator('.toast-stack')).toHaveCSS('position', 'fixed');
    // Let the entrance finish before measuring the final resting position.
    await expect(toast).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
    const toastBox = (await toast.boundingBox())!;
    expect(Math.abs(width - toastBox.x - toastBox.width - 24)).toBeLessThan(1);
    expect(Math.abs(800 - toastBox.y - toastBox.height - 24)).toBeLessThan(1);
    await page.screenshot({ path: test.info().outputPath(`toast-${width}.png`) });
    if (width === 1440) await toast.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(toast).toHaveCount(0, { timeout: 5000 });
  });
}
