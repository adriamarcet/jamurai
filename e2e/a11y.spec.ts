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
      await expect(page.locator('article.track-row')).toHaveCount(3);
      await page.getByRole('button', { name: 'Pistas eliminadas (1)' }).click();
      await page.locator('.export .ant-collapse-header').click();
      await page.waitForTimeout(600); // let the panels finish opening (fade-in)
      expect(await audit(page)).toEqual([]);

      // Tooltips (the normalize help used to be grey on grey in dark).
      await page.locator('.export-info').focus();
      const tip = page.locator('.ant-tooltip:visible');
      await expect(tip).toContainText('Iguala el volumen');
      expect(await audit(page)).toEqual([]);
    });
  });
}
