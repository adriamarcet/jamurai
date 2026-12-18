import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { wavBuffer } from './helpers';

test.use({ locale: 'es-ES' });

async function audit(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`));
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    test('has no WCAG AA violations from start to saving', async ({ page }) => {
      await page.goto('/');
      expect(await audit(page)).toEqual([]);

      await page.locator('.source-drop input[type=file]').setInputFiles({
        name: 'ensayo.wav',
        mimeType: 'audio/wav',
        buffer: wavBuffer([
          [20, 0.8],
          [3, 0],
          [25, 0.8],
          [2, 0],
          [4, 0.8],
          [2, 0],
          [15, 0.8],
        ]),
      });
      expect(await audit(page)).toEqual([]);

      await page.getByRole('button', { name: 'Analizar ensayo' }).click();
      const rows = page.locator('article.track-row');
      await expect(rows).toHaveCount(3);
      // A tag, so its chip and the coloured row are audited too.
      await rows.nth(1).getByLabel('Tag', { exact: true }).fill('Ruta 66');
      await rows.nth(1).getByLabel('Tag', { exact: true }).press('Enter');
      await expect(page.locator('.tag-chip')).toHaveCount(1);
      // A join in progress: the notice, the source row and the targets.
      await rows
        .nth(0)
        .getByRole('button', { name: /^Unir «/ })
        .click();
      await rows
        .nth(2)
        .getByRole('button', { name: /^Añadir «/ })
        .click();
      await expect(rows).toHaveCount(2);
      await expect(page.locator('.link-notice')).toBeVisible();
      await page.getByRole('button', { name: 'Pistas eliminadas (1)' }).click();
      await page.getByRole('button', { name: 'Vista previa y más formas de guardar' }).click();
      await expect(page.locator('.save-tree')).toBeVisible();
      await page.waitForTimeout(600); // let the panels finish opening (fade-in)
      expect(await audit(page)).toEqual([]);

      // The name options, open in the bar.
      await page.locator('.save-bar').getByRole('button', { name: 'Nombres de archivo' }).click();
      await expect(page.locator('.names-panel')).toBeVisible();
      expect(await audit(page)).toEqual([]);

      // The album info, open in the bar.
      await page.locator('.save-bar').getByRole('button', { name: 'Datos del álbum' }).click();
      await expect(page.locator('#save-album')).toBeVisible();
      expect(await audit(page)).toEqual([]);

      // The finished join with one piece chosen for trimming.
      await page.keyboard.press('Escape');
      await expect(page.locator('.link-notice')).toBeHidden();
      await rows
        .nth(0)
        .getByRole('button', { name: /^Trozo 2,/ })
        .click();
      await expect(rows.nth(0).getByRole('slider', { name: /^Inicio de trozo 2/ })).toBeVisible();
      expect(await audit(page)).toEqual([]);
    });

    // Tooltips (the normalize help used to be grey on grey in dark). Colour
    // contrast does not depend on the engine, and Playwright's Firefox build
    // crashes now and then on the Linux runners when a tooltip opens after
    // axe has run: audit it in Chromium only.
    test('tooltips have enough contrast', async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'contrast is engine-independent');
      await page.goto('/');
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
      await page.locator('.export-info').focus();
      await expect(page.locator('.ant-tooltip:visible')).toContainText('Iguala el volumen');
      expect(await audit(page)).toEqual([]);
    });
  });
}
