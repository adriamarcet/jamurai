import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { wavBuffer } from './helpers';

test.use({ locale: 'es-ES' });

test('analyzes a WAV and finds the songs, hiding short fragments', async ({ page }) => {
  await page.goto('/');
  await page.locator('.source-drop input[type=file]').setInputFiles({
    name: 'ensayo.wav',
    mimeType: 'audio/wav',
    buffer: wavBuffer([
      [15, 0.8],
      [3, 0],
      [20, 0.8],
      [2, 0],
      [4, 0.8],
      [2, 0],
      [12, 0.8],
    ]),
  });
  await page.getByRole('button', { name: 'Analizar ensayo' }).click();
  await expect(page.getByText('Análisis terminado: 3 pistas')).toBeVisible();
  await expect(page.getByText('Pistas eliminadas (1)')).toBeVisible();

  // Settings re-cut instantly, without analysing again.
  await page.getByRole('button', { name: 'Ajustes de corte' }).click();
  const minTrack = page.getByLabel('Duración mínima de pista').last();
  await minTrack.fill('3');
  await minTrack.blur();
  await expect(page.getByText('Análisis terminado: 4 pistas')).toBeVisible();

  // An empty field keeps the previous value instead of NaN.
  await minTrack.fill('');
  await minTrack.blur();
  await expect(minTrack).toHaveValue('3');
});

for (const fixture of ['two-songs.mp3', 'two-songs.m4a']) {
  test(`decodes ${fixture} in chunks`, async ({ page, browserName }) => {
    await page.goto('/');
    await page
      .locator('.source-drop input[type=file]')
      .setInputFiles(path.join(import.meta.dirname, 'fixtures', fixture));
    await page.getByRole('button', { name: 'Analizar ensayo' }).click();
    const done = page.getByText('Análisis terminado: 2 pistas');
    const unsupported = page.getByText('Este navegador no puede leer este tipo de audio');
    await expect(done.or(unsupported)).toBeVisible({ timeout: 20_000 });
    // AAC in Firefox depends on the codecs of the operating system.
    if (!(fixture.endsWith('.m4a') && browserName === 'firefox')) await expect(done).toBeVisible();
  });
}

test('explains what to do with a file that is not audio', async ({ page }) => {
  await page.goto('/');
  await page.locator('.source-drop input[type=file]').setInputFiles({
    name: 'notas.mp3',
    mimeType: 'audio/mpeg',
    buffer: Buffer.from('esto no es audio'.repeat(100)),
  });
  await page.getByRole('button', { name: 'Analizar ensayo' }).click();
  await expect(page.getByRole('alert')).toContainText('Este archivo no es un audio');
});

test('cancels a long analysis', async ({ page }, testInfo) => {
  const file = testInfo.outputPath('largo.wav');
  await writeFile(file, wavBuffer([[600, 0.5]], 44100));
  await page.goto('/');
  await page.locator('.source-drop input[type=file]').setInputFiles(file);
  await page.getByRole('button', { name: 'Analizar ensayo' }).click();
  await page.getByRole('button', { name: 'Cancelar análisis' }).click();
  await expect(page.getByText('Análisis cancelado.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analizar ensayo' })).toBeVisible();
});
