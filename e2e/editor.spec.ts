import { expect, test, type Page } from '@playwright/test';
import { wavBuffer } from './helpers';

test.use({ locale: 'es-ES' });

async function openRehearsal(page: Page) {
  await page.goto('/');
  await page.locator('.source-drop input[type=file]').setInputFiles({
    name: 'ensayo.wav',
    mimeType: 'audio/wav',
    // 3 songs and a 4 s fragment (hidden as short).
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
  await expect(page.getByRole('heading', { name: '3 pistas' })).toBeVisible();
}

const rows = (page: Page) => page.locator('article.track-row');

test('renames on blur, marks favorites, tags and filters', async ({ page }) => {
  await openRehearsal(page);
  const name = rows(page).nth(1).getByLabel('Nombre de la pista');
  await name.fill('Ruta 66');
  await page.getByRole('heading', { name: '3 pistas' }).click(); // leave the field without Enter
  await expect(rows(page).nth(1)).toHaveAttribute('aria-label', 'Ruta 66');

  await rows(page).nth(1).getByRole('button', { name: 'Marcar como favorita' }).click();
  await rows(page).nth(0).getByLabel('Tag', { exact: true }).fill('Intro');
  await rows(page).nth(0).getByLabel('Tag', { exact: true }).press('Enter');
  // The tag is not a name: an unnamed track stays "Pista NN".
  await expect(rows(page).nth(0)).toHaveAttribute('aria-label', 'Pista 01');

  await page.locator('.editor').getByText('Solo favoritas').click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toHaveAttribute('aria-label', 'Ruta 66');
  await page.locator('.editor').getByText('Solo favoritas').click();
  await expect(rows(page)).toHaveCount(3);
});

test('tags: created in the row or the bar, coloured, renamed and deleted', async ({ page }) => {
  await openRehearsal(page);
  const bar = page.locator('.tags-bar');
  await bar.getByRole('button', { name: 'Nuevo tag' }).click();
  await page.getByRole('dialog').getByLabel('Nombre del tag').fill('Intro');
  await page.getByRole('dialog').getByLabel('Nombre del tag').press('Enter');
  await expect(bar.locator('.tag-chip')).toHaveText(['Intro0']);

  // Pick it for the first track; type a new one for the second.
  await rows(page).nth(0).getByLabel('Tag', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option', { hasText: 'Intro' }).click();
  await rows(page).nth(1).getByLabel('Tag', { exact: true }).fill('Ruta 66');
  await rows(page).nth(1).getByLabel('Tag', { exact: true }).press('Enter');
  await expect(bar.locator('.tag-chip')).toHaveText(['Intro1', 'Ruta 661']);
  await expect(rows(page).nth(0)).toHaveClass(/has-tag/);
  const border = (i: number) =>
    rows(page)
      .nth(i)
      .evaluate((el) => getComputedStyle(el).borderInlineStartColor);
  expect(await border(0)).not.toBe(await border(1));
  // The whole row is tinted with its tag's colour.
  const bg = (i: number) =>
    rows(page)
      .nth(i)
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await bg(0)).not.toBe(await bg(2));

  // Rename: every track of the tag follows.
  // Firefox under load can drop the menu click while the rows re-render: retry the whole step.
  await expect(async () => {
    if (!(await page.getByRole('dialog').isVisible())) {
      await bar.getByRole('button', { name: 'Opciones de «Intro»' }).click({ timeout: 2000 });
      await page.getByRole('menuitem', { name: 'Renombrar' }).dispatchEvent('click', {}, { timeout: 2000 });
    }
    await page.getByRole('dialog').getByLabel('Nombre del tag').fill('Obertura', { timeout: 2000 });
    await page.getByRole('dialog').getByRole('button', { name: 'Renombrar' }).click({ timeout: 2000 });
    await expect(rows(page).nth(0).locator('.track-tag')).toContainText('Obertura', { timeout: 1000 });
  }).toPass();

  // Delete: its tracks are left without a tag.
  await expect(async () => {
    if (!(await page.getByRole('dialog').isVisible())) {
      await bar.getByRole('button', { name: 'Opciones de «Ruta 66»' }).click({ timeout: 2000 });
      await page.getByRole('menuitem', { name: 'Borrar' }).dispatchEvent('click', {}, { timeout: 2000 });
    }
    await page.getByRole('dialog').getByRole('button', { name: 'Borrar' }).click({ timeout: 2000 });
    await expect(bar.locator('.tag-chip')).toHaveText(['Obertura1'], { timeout: 1000 });
  }).toPass();
  await expect(rows(page).nth(1)).not.toHaveClass(/has-tag/);
});

test('removes, restores, joins, splits and undoes', async ({ page }) => {
  await openRehearsal(page);

  // Remove the second track: numbers stay without gaps.
  await rows(page).nth(1).getByRole('button', { name: 'Quitar' }).click();
  await expect(rows(page)).toHaveCount(2);
  // The toast offers to undo right away.
  await page.locator('.toast-undo').getByRole('button', { name: 'Deshacer' }).click();
  await expect(rows(page)).toHaveCount(3);
  await rows(page).nth(1).getByRole('button', { name: 'Quitar' }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(page.locator('.track-num')).toHaveText(['01', '02']);
  await page.getByRole('button', { name: 'Pistas eliminadas (2)' }).click();
  await page.getByRole('button', { name: 'Restaurar' }).first().click();
  await expect(rows(page)).toHaveCount(3);

  // Restore the short fragment as well, then join it to the previous song.
  await page.getByRole('button', { name: 'Restaurar' }).first().click();
  await expect(rows(page)).toHaveCount(4);
  // Short tracks used to show an empty waveform and 0:00 (known bug).
  await expect(rows(page).nth(2).locator('.track-clock')).toHaveText('0:05');
  const ink = await rows(page)
    .nth(2)
    .locator('canvas')
    .first()
    .evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++;
      return n;
    });
  expect(ink).toBeGreaterThan(100);
  // Join the fragment to the song before it: dry splice, no silence in between.
  await rows(page)
    .nth(1)
    .getByRole('button', { name: /^Unir «/ })
    .click();
  await rows(page)
    .nth(2)
    .getByRole('button', { name: /^Añadir «/ })
    .click();
  await page.getByRole('button', { name: 'Hecho' }).click();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(1).locator('.track-clock')).toHaveText('0:31');

  // Undo the join with the keyboard, redo with the button.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(rows(page)).toHaveCount(4);
  await page.getByRole('button', { name: 'Rehacer' }).click();
  await expect(rows(page)).toHaveCount(3);

  // Split at the playhead: click in the middle of the waveform first.
  const wave = rows(page).nth(1).locator('.track-wave-box');
  const box = (await wave.boundingBox())!;
  await wave.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await rows(page).nth(1).getByRole('button', { name: 'Partir aquí' }).click();
  await expect(rows(page)).toHaveCount(4);

  // Reset goes back to the automatic cuts.
  await expect(page.locator('.editor-history').getByRole('button', { name: 'Resetear' })).toBeEnabled();
  await page.locator('.editor-history').getByRole('button', { name: 'Resetear' }).click();
  const confirm = page.locator('.ant-popconfirm:visible');
  await expect(confirm).toBeVisible();
  // antd re-aligns the popover right after it opens; under load a real click
  // can land where it was a frame earlier. Fire the click on the button itself.
  await confirm.getByRole('button', { name: 'Resetear' }).dispatchEvent('click');
  await expect(confirm).toBeHidden();
  await expect(rows(page)).toHaveCount(3);
});

test('joins tracks from anywhere in the order marked, trims a piece and separates', async ({ page }) => {
  await openRehearsal(page);
  // Third track first, then the first one: the join takes the place of the third.
  await rows(page)
    .nth(2)
    .getByRole('button', { name: /^Unir «/ })
    .click();
  await rows(page)
    .nth(0)
    .getByRole('button', { name: /^Añadir «/ })
    .click();
  await expect(page.locator('.link-notice')).toContainText('Pista 03 → Pista 01');
  await page.keyboard.press('Escape');
  await expect(page.locator('.link-notice')).toBeHidden();
  await expect(rows(page)).toHaveCount(2);
  await expect(page.locator('.track-num')).toHaveText(['01', '02']);
  const join = rows(page).nth(1);
  // 15 s song + margins, then the 20 s song + margins, back to back.
  await expect(join.locator('.track-clock')).toHaveText('0:36');
  await expect(join.getByRole('group', { name: '2 trozos' })).toBeVisible();

  // No handles for the whole join; choose a piece to trim it.
  await expect(join.getByRole('slider')).toHaveCount(0);
  await join.getByRole('button', { name: /^Trozo 2,/ }).click();
  const end = join.getByRole('slider', { name: /^Final de trozo 2/ });
  await end.focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(join.locator('.track-clock')).toHaveText('0:34');

  // Removing one piece leaves a broken link; restoring mends the join.
  await join.getByRole('button', { name: 'Quitar trozo 2' }).click();
  await expect(rows(page)).toHaveCount(2);
  await rows(page)
    .getByRole('button', { name: /^Enlace roto/ })
    .click();
  // The menu can open past the viewport edge in Firefox: fire the click on the item itself.
  await page.getByRole('menuitem', { name: 'Restaurar pista' }).dispatchEvent('click');
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(1).locator('.track-clock')).toHaveText('0:34');

  // Scissors: back to two tracks.
  await rows(page).nth(1).getByRole('button', { name: 'Separar los trozos 1 y 2' }).click();
  await expect(rows(page)).toHaveCount(3);
});

test('moves a handle with the mouse and the keyboard, beyond the original cut', async ({ page }) => {
  await openRehearsal(page);
  const row = rows(page).nth(1);
  const start = row.getByRole('slider', { name: /Inicio de/ });
  const before = Number(await start.getAttribute('aria-valuenow'));

  await start.focus();
  await expect(row.locator('.loupe')).toBeVisible();
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(start).toHaveAttribute('aria-valuenow', String(Math.round((before - 2) * 10) / 10));
  await expect(row.getByRole('button', { name: 'Restablecer recorte' })).toBeEnabled();

  const h = (await start.boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await expect(page.getByRole('tooltip', { name: 'Arrastra para recortar' })).toBeVisible();
  await page.mouse.down();
  await page.mouse.move(h.x + 60, h.y + h.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(Number(await start.getAttribute('aria-valuenow'))).toBeGreaterThan(before - 2);

  await row.getByRole('button', { name: 'Restablecer recorte' }).click();
  await expect(start).toHaveAttribute('aria-valuenow', String(before));
});

test('plays one track at a time and moves with the keyboard', async ({ page }) => {
  await openRehearsal(page);
  await rows(page)
    .nth(0)
    .getByRole('button', { name: /^Escuchar/ })
    .click();
  await expect(rows(page).nth(0).getByText('sonando')).toBeVisible();
  await expect(rows(page).nth(0).locator('.track-clock')).not.toHaveText(/^0:00 \//, { timeout: 15_000 });

  await page.keyboard.press('ArrowDown');
  await expect(rows(page).nth(1).getByText('sonando')).toBeVisible();
  await expect(rows(page).nth(0).getByText('sonando')).toHaveCount(0);

  await page.keyboard.press(' ');
  await expect(rows(page).nth(1).getByText('en pausa')).toBeVisible();
});

test('moving a handle while playing plays again from the new cut', async ({ page }) => {
  await openRehearsal(page);
  const row = rows(page).nth(0);
  await row.getByRole('button', { name: /^Escuchar/ }).click();
  const clock = row.locator('.track-clock');
  // Let it play past 0:03 so a restart is visible.
  await expect(clock).toHaveText(/^0:0[3-9] \//, { timeout: 20_000 });

  // Start handle: playback jumps back to the new start (the clock counts from it).
  const start = row.getByRole('slider', { name: /Inicio de/ });
  await start.focus();
  await start.press('Shift+ArrowRight');
  await expect(clock).toHaveText(/^0:0[0-1] \//);
  await expect(row.getByText('sonando')).toBeVisible();

  // End handle: playback jumps to two seconds before the new end.
  const end = row.getByRole('slider', { name: /Final de/ });
  await end.focus();
  await end.press('Shift+ArrowLeft');
  const secs = (s: string) => Number(s.split(':')[0]) * 60 + Number(s.split(':')[1]);
  await expect(async () => {
    const [p, d] = (await clock.innerText()).split(/\s*\/\s*/);
    expect(secs(d!) - secs(p!.trim())).toBeLessThanOrEqual(2);
  }).toPass();
  await expect(row.getByText('sonando')).toBeVisible();
});

test('switching a fade on while playing plays the part where it is heard', async ({ page }) => {
  await openRehearsal(page);
  const row = rows(page).nth(0);
  await row.getByRole('button', { name: /^Escuchar/ }).click();
  const clock = row.locator('.track-clock');
  await expect(clock).toHaveText(/^0:0[3-9] \//, { timeout: 20_000 });
  const secs = (s: string) => Number(s.split(':')[0]) * 60 + Number(s.split(':')[1]);

  // Fade in: back to the start of the track.
  await row.getByRole('checkbox', { name: 'Fundido de entrada' }).check();
  await expect(clock).toHaveText(/^0:0[0-1] \//);
  await expect(row.getByText('sonando')).toBeVisible();

  // Fade out (3 s): from 2 s before it begins, so about 5 s before the end.
  await row.getByRole('checkbox', { name: 'Fundido de salida' }).check();
  await expect(async () => {
    const [p, d] = (await clock.innerText()).split(/\s*\/\s*/);
    const left = secs(d!) - secs(p!.trim());
    expect(left).toBeLessThanOrEqual(5);
    expect(left).toBeGreaterThanOrEqual(3);
  }).toPass();
  await expect(row.getByText('sonando')).toBeVisible();
});

test('removing the track that is playing stops playback', async ({ page }) => {
  await openRehearsal(page);
  const row = rows(page).nth(1);
  await row.getByRole('button', { name: /^Escuchar/ }).click();
  await expect(row.getByText('sonando')).toBeVisible();
  await row.getByRole('button', { name: 'Quitar' }).click();
  // Bring it back: it must be paused, not still sounding in the background.
  await page.locator('.toast-undo').getByRole('button', { name: 'Deshacer' }).click();
  await expect(rows(page).nth(1).getByText('en pausa')).toBeVisible();
  await expect(page.getByText('sonando')).toHaveCount(0);
});
