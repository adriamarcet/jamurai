/// <reference lib="dom" />
import { expect, test } from '@playwright/test';
import { wavBuffer } from './helpers';

test.use({ locale: 'es-ES', serviceWorkers: 'allow' });

test('works offline after the first visit and never caches audio', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload(); // now controlled by the service worker
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Suelta aquí la grabación del ensayo' })).toBeVisible();

  // The whole flow still works without network, workers and fonts included.
  await page.locator('.source-drop input[type=file]').setInputFiles({
    name: 'ensayo.wav',
    mimeType: 'audio/wav',
    buffer: wavBuffer([
      [20, 0.8],
      [3, 0],
      [25, 0.8],
    ]),
  });
  await page.getByRole('button', { name: 'Analizar ensayo' }).click();
  await expect(page.locator('article.track-row')).toHaveCount(2);
  await page
    .locator('article.track-row')
    .first()
    .getByRole('button', { name: /^Escuchar/ })
    .click();
  await expect(page.getByText('sonando')).toBeVisible();

  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const req of await (await caches.open(name)).keys()) urls.push(req.url);
    }
    return urls;
  });
  expect(cached.length).toBeGreaterThan(5);
  for (const url of cached) {
    expect(url).toMatch(
      /\/(index\.html|manifest\.webmanifest|icon[\w-]*\.(png|svg)|apple-touch-icon\.png|assets\/.+\.(js|css|woff2))(\?.*)?$/,
    );
  }
});
