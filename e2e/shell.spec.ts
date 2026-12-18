import { expect, test } from '@playwright/test';

test.describe('app shell', () => {
  test('defaults to Spanish for a Spanish browser', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'es-ES' });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByText('Suelta aquí la grabación del ensayo')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await context.close();
  });

  test('defaults to English for any other language', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'ca-ES' });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByText('Drop your rehearsal recording here')).toBeVisible();
    await context.close();
  });

  test('follows the system theme on the first visit', async ({ browser }) => {
    for (const [colorScheme, expected] of [
      ['dark', 'dark'],
      ['light', 'light'],
    ] as const) {
      const context = await browser.newContext({ locale: 'en-US', colorScheme });
      const page = await context.newPage();
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', expected);
      await context.close();
    }
  });

  test('follows the system theme and can be overridden', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'en-US', colorScheme: 'dark' });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByText('System', { exact: true })).toHaveCount(0);
    await page.getByRole('radio', { name: 'Light' }).locator('xpath=..').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await context.close();
  });

  test('loads no fonts or scripts from third parties', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (r) => {
      if (!r.url().startsWith('http://localhost')) external.push(r.url());
    });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(external).toEqual([]);
  });
});

test('shows the chosen file name without cutting it at the first dot', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-ES' });
  const page = await context.newPage();
  await page.goto('/');
  await page.locator('.source-drop input[type=file]').setInputFiles({
    name: 'ensayo.12.dic.mp3',
    mimeType: 'audio/mpeg',
    buffer: Buffer.alloc(1024),
  });
  await expect(page.getByRole('heading', { name: 'ensayo.12.dic' })).toBeVisible();
  await context.close();
});
