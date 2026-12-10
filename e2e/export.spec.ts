/// <reference lib="dom" />
/// <reference lib="dom.asynciterable" />
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { readZip, wavBuffer, wavSeconds } from './helpers';

test.use({ locale: 'es-ES' });

// Force the ZIP through the path every browser has (origin-private file, then
// a download), instead of Chrome's native save dialog.
test.beforeEach(async ({ page }) => {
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
  await rows.nth(1).getByLabel('Canción', { exact: true }).fill('Ruta 66');
  await rows.nth(1).getByLabel('Canción', { exact: true }).press('Enter');
  // Bring back the short fragment and join it to the second track.
  await page.getByRole('button', { name: 'Pistas eliminadas (1)' }).click();
  // Under heavy load Firefox can drop this click while the row above is
  // still re-rendering after the tag field loses focus: retry until it lands.
  await expect(async () => {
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

/** Options of the antd Segmented controls in the save panel. */
async function pick(page: Page, label: string) {
  await page.locator('.export .ant-segmented-item', { hasText: label }).click();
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
  expect([...zip.keys()]).toEqual([
    `${date} - 01 - Pista 01.wav`,
    `${date} - 02 - Ruta 66 FAVORITA.wav`,
    `${date} - 03 - Pista 03.wav`,
  ]);
  const [first, second] = [...zip.values()];
  expect(wavSeconds(first!)).toBeCloseTo(18.5, 1); // 20.5 s minus the 2 s trimmed
  expect(wavSeconds(second!)).toBeCloseTo(31, 0); // song + fragment, spliced dry
  expect(first!.readUInt16LE(34)).toBe(16);
  expect(first!.readUInt32LE(24)).toBe(22050);
});

test('saves only favorites as MP3 inside a folder per song', async ({ page }) => {
  test.setTimeout(60_000);
  await prepare(page);
  await pick(page, 'MP3');
  await pick(page, '192 kbps');
  await expect(page.getByLabel('Normalizar volumen')).toBeChecked();
  await page.locator('.export').getByLabel('Solo favoritas').check();
  await page.getByLabel('Una carpeta por canción').check();

  const { zip } = await saveZip(page);
  const files = [...zip.entries()].filter(([n]) => !n.endsWith('/'));
  expect(files.map(([n]) => n)).toEqual([
    expect.stringMatching(/^Ruta 66\/\d{4}-\d{2}-\d{2} - 02 - Ruta 66 FAVORITA\.mp3$/),
  ]);
  const mp3 = files[0]![1];
  // About 31 s at 192 kbps, starting with an MPEG audio frame.
  expect(mp3.length).toBeGreaterThan(600_000);
  expect(mp3.length).toBeLessThan(900_000);
  const sync = mp3.indexOf(Buffer.from([0xff]));
  expect(mp3[sync + 1]! & 0xe0).toBe(0xe0);
});

test('cancels a save half way', async ({ page }) => {
  await prepare(page);
  await pick(page, 'MP3');
  await pick(page, '320 kbps');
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
