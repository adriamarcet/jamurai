import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { wavBuffer } from './helpers';

test.use({ locale: 'es-ES' });

const audio = {
  name: 'ensayo.12.dic.wav',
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
};
const other = {
  ...audio,
  name: 'otro.wav',
  buffer: wavBuffer([
    [30, 0.8],
    [3, 0],
    [30, 0.8],
  ]),
};

const drop = (page: Page, file: typeof audio) => page.locator('.source-drop input[type=file]').setInputFiles(file);
const rows = (page: Page) => page.locator('article.track-row');

async function work(page: Page) {
  await page.goto('/');
  await drop(page, audio);
  await page.getByRole('button', { name: 'Analizar ensayo' }).click();
  await expect(rows(page)).toHaveCount(3);
  await rows(page).nth(1).getByLabel('Nombre de la pista').fill('Ruta 66');
  await rows(page).nth(1).getByLabel('Nombre de la pista').press('Enter');
  await rows(page).nth(2).getByRole('button', { name: 'Quitar' }).click();
  await expect(rows(page)).toHaveCount(2);
  await page.waitForTimeout(800); // autosave
}

test('continues a recent rehearsal after reloading, only with the same audio', async ({ page }) => {
  await work(page);
  await page.reload();

  const recent = page.getByRole('region', { name: 'Ensayos recientes' });
  await expect(recent.getByText('ensayo.12.dic', { exact: true })).toBeVisible();
  await expect(recent.getByText(/^2 pistas, 1:11/)).toBeVisible();
  await recent.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText('Elige el audio de «ensayo.12.dic» para continuar')).toBeVisible();

  await drop(page, other);
  await expect(page.getByText('Este no es el audio de «ensayo.12.dic»')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);

  await drop(page, audio);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(1)).toHaveAttribute('aria-label', 'Ruta 66');
  await expect(page.getByRole('button', { name: 'Analizar ensayo' })).toHaveCount(0);
});

test('asks before overwriting saved work when the same audio is chosen again', async ({ page }) => {
  await work(page);
  await page.reload();
  await drop(page, audio);
  await expect(page.getByText(/Ya trabajaste en este ensayo/)).toBeVisible();
  await page.getByRole('button', { name: 'Empezar de cero' }).click();
  await page.getByRole('button', { name: 'Analizar ensayo' }).click();
  await expect(rows(page)).toHaveCount(3);
  await page.waitForTimeout(800); // give autosave the chance to (wrongly) overwrite

  await page.reload();
  await drop(page, audio);
  await page.getByRole('button', { name: 'Continuar donde lo dejé' }).click();
  // Starting over does not erase anything until the first edit.
  await expect(rows(page)).toHaveCount(2);
});

test('moves the work to another browser with a .jamurai project', async ({ page, browser }) => {
  await work(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Vista previa y más formas de guardar' }).click();
  await page.getByRole('button', { name: 'Descargar proyecto .jamurai' }).click();
  const d = await download;
  expect(d.suggestedFilename()).toBe('ensayo.12.dic.jamurai');
  const text = await readFile((await d.path())!, 'utf8');
  expect(text.length).toBeLessThan(10_000); // metadata only, no audio

  const fresh = await (await browser.newContext({ locale: 'es-ES' })).newPage();
  await fresh.goto('/');
  await fresh
    .getByRole('region', { name: 'Ensayos recientes' })
    .locator('input[type=file]')
    .setInputFiles({
      name: 'ensayo.12.dic.jamurai',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });
  await expect(fresh.getByText('Elige el audio de «ensayo.12.dic» para continuar')).toBeVisible();
  await drop(fresh, audio);
  await expect(rows(fresh)).toHaveCount(2);
  await expect(rows(fresh).nth(1)).toHaveAttribute('aria-label', 'Ruta 66');
  await expect(fresh.getByRole('button', { name: 'Pistas eliminadas (2)' })).toBeVisible();
});
