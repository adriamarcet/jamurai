/// <reference lib="dom" />
/// <reference lib="dom.asynciterable" />
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { readZip, wavBuffer, wavSeconds } from './helpers';

test.use({ locale: 'es-ES' });

// Force the ZIP through the path every browser has (origin-private file, then
// a download), instead of Chrome's native save dialog.
test.beforeEach(async ({ page }) => {
  // Preparing the rehearsal and saving it takes a while in Firefox under load.
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
  });
});

async function prepare(page: Page) {
  await page.goto('/');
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
  await page.getByRole('button', { name: 'Analizar ensayo' }).click();
  const rows = page.locator('article.track-row');
  await expect(rows).toHaveCount(3);
  // Trim 2 s off the start of the first track.
  await rows
    .nth(0)
    .getByRole('slider', { name: /Inicio de/ })
    .focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  // Rename, tag and mark the second as favorite.
  await rows.nth(1).getByLabel('Nombre de la pista').fill('Ruta 66');
  await rows.nth(1).getByLabel('Nombre de la pista').press('Enter');
  await rows.nth(1).getByRole('button', { name: 'Marcar como favorita' }).click();
  await rows.nth(1).getByLabel('Tag', { exact: true }).fill('Ruta 66');
  await rows.nth(1).getByLabel('Tag', { exact: true }).press('Enter');
  // Bring back the short fragment and join it to the second track.
  // Under heavy load Firefox can drop these clicks while the rows re-render
  // after the song field closes: retry until the panel opens and the fragment is back.
  await expect(async () => {
    if (!(await page.getByRole('button', { name: 'Restaurar' }).isVisible()))
      await page.getByRole('button', { name: 'Pistas eliminadas (1)' }).click({ timeout: 2000 });
    await page.getByRole('button', { name: 'Restaurar' }).click({ timeout: 2000 });
    await expect(rows).toHaveCount(4, { timeout: 1000 });
  }).toPass();
  await rows
    .nth(1)
    .getByRole('button', { name: /^Unir «/ })
    .click();
  await rows
    .nth(2)
    .getByRole('button', { name: /^Añadir «/ })
    .click();
  await page.getByRole('button', { name: 'Hecho' }).click();
  await expect(rows).toHaveCount(3);
  return rows;
}

/** Options of the antd Segmented controls in the save bar. */
async function pick(page: Page, label: string) {
  await page.locator('.save-bar .ant-segmented-item', { hasText: label }).click();
}

async function saveZip(page: Page) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Guardar ZIP' }).click();
  const d = await download;
  await expect(page.getByText(/guardadas? en Jamurai_/)).toBeVisible();
  return { name: d.suggestedFilename(), zip: readZip(await readFile((await d.path())!)) };
}

test('saves a ZIP of WAVs at original quality with the edits applied', async ({ page }) => {
  await prepare(page);
  await pick(page, 'WAV');
  await expect(page.getByLabel('Normalizar volumen')).not.toBeChecked();

  const { name, zip } = await saveZip(page);
  const date = name.match(/^Jamurai_(\d{4}-\d{2}-\d{2})\.zip$/)![1];
  // A folder per tag by default: the tagged track goes into its folder.
  expect([...zip.keys()].filter((n) => !n.endsWith('/'))).toEqual([
    `${date} - 01 - Pista 01.wav`,
    `Ruta 66/${date} - 02 - Ruta 66 FAVORITA.wav`,
    `${date} - 03 - Pista 03.wav`,
  ]);
  const [first, second] = [...zip.entries()].filter(([n]) => !n.endsWith('/')).map(([, v]) => v);
  expect(wavSeconds(first!)).toBeCloseTo(18.5, 1); // 20.5 s minus the 2 s trimmed
  expect(wavSeconds(second!)).toBeCloseTo(31, 0); // song + fragment, spliced dry
  expect(first!.readUInt16LE(34)).toBe(16);
  expect(first!.readUInt32LE(24)).toBe(22050);
});

test('saves only favorites as MP3 inside a folder per tag', async ({ page }) => {
  await prepare(page);
  await pick(page, 'MP3');
  await pick(page, '192');
  await expect(page.getByLabel('Normalizar volumen')).toBeChecked();
  await page.locator('.save-bar').getByLabel('Solo favoritas').check();
  await expect(page.getByLabel('Una carpeta por tag')).toBeChecked();

  const { zip } = await saveZip(page);
  const files = [...zip.entries()].filter(([n]) => !n.endsWith('/'));
  expect(files.map(([n]) => n)).toEqual([
    expect.stringMatching(/^Ruta 66\/\d{4}-\d{2}-\d{2} - 02 - Ruta 66 FAVORITA\.mp3$/),
  ]);
  const mp3 = files[0]![1];
  // About 31 s at 192 kbps: an ID3v2.3 tag, then MPEG audio frames.
  expect(mp3.length).toBeGreaterThan(600_000);
  expect(mp3.length).toBeLessThan(900_000);
  expect(mp3.toString('latin1', 0, 4)).toBe('ID3\x03');
  const audioStart = 10 + ((mp3[6]! << 21) | (mp3[7]! << 14) | (mp3[8]! << 7) | mp3[9]!);
  expect(mp3[audioStart]).toBe(0xff);
  expect(mp3[audioStart + 1]! & 0xe0).toBe(0xe0);
  // The real track number among all rows, even when saving only favorites.
  const tag = mp3.toString('latin1', 0, audioStart);
  expect(tag).toContain('Ruta 66');
  expect(tag).toContain('2/3');
});

test('writes the album info into the files', async ({ page }) => {
  await prepare(page);
  await pick(page, 'WAV');
  await page.getByRole('button', { name: 'Datos del álbum' }).click();
  await page.getByLabel('Artista o grupo').fill('Los Jamurai');
  await page.getByLabel('Álbum').fill('Ensayo con Ana');
  await expect(page.getByText('Ejemplo: Pista 01 · Los Jamurai · Ensayo con Ana')).toBeVisible();

  const { zip } = await saveZip(page);
  const wav = [...zip.entries()].find(([n]) => n.includes('Ruta 66 FAVORITA'))![1];
  const trailer = wav.toString('latin1', 44 + wav.readUInt32LE(40));
  expect(trailer).toContain('LIST');
  expect(trailer).toContain('INAM');
  expect(trailer).toContain('Los Jamurai');
  expect(trailer).toContain('Ensayo con Ana');
  expect(trailer).toContain('id3 ');
  expect(wav.readUInt32LE(4)).toBe(wav.length - 8);

  // Off: plain files again (the panel stays open after saving).
  await page.getByLabel('Escribir datos en los archivos').click();
  await expect(page.getByText('Los archivos se guardarán sin datos.')).toBeVisible();
});

test('cancels a save half way', async ({ page }) => {
  await prepare(page);
  await pick(page, 'MP3');
  await pick(page, '320');
  await page.getByRole('button', { name: 'Guardar ZIP' }).click();
  await page.getByRole('button', { name: 'Cancelar guardado' }).click();
  await expect(page.getByText('Guardado cancelado.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Guardar ZIP' })).toBeVisible();
});

test('saves loose files in a folder where the browser allows it', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chrome and Edge can pick a folder');
  await page.addInitScript(() => {
    // Stand-in for the folder dialog: the origin-private folder.
    (window as unknown as { showDirectoryPicker: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker = () =>
      navigator.storage.getDirectory();
  });
  await prepare(page);
  await pick(page, 'WAV');
  await page.getByLabel('Una carpeta por tag').uncheck();
  await page.getByRole('button', { name: 'Vista previa y más formas de guardar' }).click();
  await page.getByRole('button', { name: 'Guardar en una carpeta' }).click();
  await expect(page.getByText(/guardadas en la carpeta Jamurai_/)).toBeVisible();
  const files = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const out: string[] = [];
    for await (const [dirName, dir] of (
      root as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }
    ).entries()) {
      if (dir.kind !== 'directory') continue;
      for await (const [n, f] of (
        dir as unknown as { entries(): AsyncIterable<[string, FileSystemFileHandle]> }
      ).entries()) {
        out.push(`${dirName}/${n}:${(await f.getFile()).size}`);
      }
    }
    return out.sort();
  });
  expect(files).toHaveLength(3);
  expect(files[1]).toMatch(/^Jamurai_[\d-]+\/[\d-]+ - 02 - Ruta 66 FAVORITA\.wav:\d+$/);
});

test('names: numbering within tags, own prefix, no favorite text, main folder', async ({ page }) => {
  await prepare(page);
  await pick(page, 'WAV');
  const names = page.locator('.names-panel');
  await page.locator('.save-bar').getByRole('button', { name: 'Nombres de archivo' }).click();
  await names.getByLabel('Dentro de cada tag').check();
  await names.getByLabel('Prefijo común').fill('Los Martes');
  await names.getByLabel('Texto para favoritas').fill('');
  await names.getByLabel('Carpeta principal').fill('Ensayo');
  await expect(names).toContainText('Ejemplo: Ensayo/Los Martes - 01 - Pista 01.wav');

  const { zip } = await saveZip(page);
  expect([...zip.keys()].filter((n) => !n.endsWith('/'))).toEqual([
    'Ensayo/Los Martes - 01 - Pista 01.wav',
    'Ensayo/Ruta 66/Los Martes - 01 - Ruta 66.wav',
    'Ensayo/Los Martes - 02 - Pista 03.wav',
  ]);
});

test('saves one track on its own from its row', async ({ page }) => {
  await prepare(page);
  await pick(page, 'WAV');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Guardar solo Ruta 66' }).click();
  const d = await download;
  expect(d.suggestedFilename()).toMatch(/^\d{4}-\d{2}-\d{2} - 02 - Ruta 66 FAVORITA\.wav$/);
  const wav = await readFile((await d.path())!);
  expect(wav.toString('latin1', 0, 4)).toBe('RIFF');
  expect(wavSeconds(wav)).toBeCloseTo(31, 0); // the join, as one file
  await expect(page.getByText(/^Guardada /)).toBeVisible();
});

test('on a phone the options open in a drawer', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await prepare(page);
  await expect(page.locator('.save-bar').getByText('Normalizar volumen')).toHaveCount(0);
  await page.locator('.save-bar').getByRole('button', { name: 'Opciones' }).click();
  await expect(page.locator('.save-drawer').getByText('Normalizar volumen')).toBeVisible();
});
