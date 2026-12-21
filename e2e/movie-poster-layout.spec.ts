import { expect, test } from '@playwright/test';

const shapes = [
  { width: 200, height: 300 },
  { width: 320, height: 180 },
  { width: 240, height: 240 },
];
const films = ['Portrait', 'Landscape', 'Square', 'Missing', 'Broken', 'Another portrait'].map((title, i) => ({
  id: i + 1,
  title,
  thumbnail_url: i === 3 ? '' : `/poster-fixtures/${i === 5 ? 0 : i}.svg`,
  release_date: '2025-01-01',
  price: 1000,
  rating: 4,
  has_purchased: i === 1,
}));

for (const layout of [
  { path: '/', cards: 'app-movie-carousel .mc-card', media: '.mc-poster', gradient: '.mc-gradient' },
  { path: '/films?genre=Drama&q=film', cards: 'a.film-card', media: '.film-card__media', gradient: '.film-card__gradient' },
]) {
  test(`movie posters fill their cards on ${layout.path}`, async ({ page }) => {
    await page.route(/\/api\/movies\/catalog\//, route => route.fulfill({
      json: { results: films, page: 1, total_pages: 1, count: films.length },
    }));
    await page.route('**/api/movies/featured/', route => route.fulfill({ json: { result: null } }));
    await page.route('**/api/movies/genres/', route => route.fulfill({ json: { results: [] } }));

    let releaseLandscape!: () => void;
    const landscapePending = new Promise<void>(resolve => { releaseLandscape = resolve; });
    await page.route('**/poster-fixtures/*.svg', async route => {
      const index = Number(new URL(route.request().url()).pathname.split('/').at(-1)?.split('.')[0]);
      const shape = shapes[index];
      if (!shape) {
        await route.fulfill({ status: 404 });
        return;
      }
      if (index === 1) await landscapePending;
      const { width, height } = shape;
      await route.fulfill({
        contentType: 'image/svg+xml',
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="red"/></svg>`,
      });
    });

    await page.goto(layout.path);
    const cards = page.locator(layout.cards);
    const card = (title: string) => cards.filter({ hasText: title }).first();
    const landscape = card('Landscape');
    const landscapeImage = landscape.locator('img');
    try {
      await expect(landscape.locator('app-movie-poster svg')).toBeVisible();
      await expect(landscapeImage).toHaveAttribute('loading', 'lazy');
      const beforeLoad = await landscape.boundingBox();
      releaseLandscape();
      await expect.poll(() => landscapeImage.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(320);
      expect(await landscape.boundingBox()).toEqual(beforeLoad);
    } finally {
      releaseLandscape();
    }

    await expect(card('Missing').locator('img')).toHaveCount(0);
    await expect(card('Broken').locator('img')).toHaveAttribute('hidden', '');
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [i, { title }] of films.slice(0, shapes.length).entries()) {
        const tile = cards.filter({ has: page.getByText(title, { exact: true }) }).first();
        const image = tile.locator('img');
        await expect.poll(() => image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
          .toEqual([shapes[i].width, shapes[i].height]);
        await expect(image).toHaveCSS('object-fit', 'cover');
        await expect(image).toHaveCSS('object-position', '50% 50%');
        const media = tile.locator(layout.media);
        expect(await image.boundingBox()).toEqual(await media.boundingBox());
        expect(await tile.locator(layout.gradient).boundingBox()).toEqual(await media.boundingBox());
        const [outer, inner] = await Promise.all([tile.boundingBox(), media.boundingBox()]);
        expect(outer!.height - inner!.height).toBeCloseTo(2, 0);
        expect(inner!.width / inner!.height).toBeCloseTo(4 / 5, 2);
      }
    }
  });
}
