import { expect, test, type Page } from '@playwright/test';

const LABELS = ['Início', 'Transações', 'A classificar', 'Planejamento', 'Mais'];
const ROUTES = ['/', '/transacoes', '/a-classificar', '/planejamento', '/mais'];
const nav = (page: Page) => page.getByRole('navigation', { name: 'Navegação principal' });

test('html em português', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
});

test('sem erros no console nas 5 telas', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  for (const path of ROUTES) await page.goto(path);
  expect(errors).toEqual([]);
});

test.describe('celular', () => {
  test.skip(({ isMobile }) => !isMobile);

  test('barra inferior com as 5 seções na ordem', async ({ page }) => {
    await page.goto('/');
    await expect(nav(page).getByRole('link')).toHaveText(LABELS);
  });

  test('navega e marca a página atual', async ({ page }) => {
    await page.goto('/');
    await nav(page).getByRole('link', { name: 'Transações' }).click();
    await expect(page).toHaveURL('/transacoes');
    await expect(nav(page).getByRole('link', { name: 'Transações' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Transações');
  });

  test('alvos de toque de pelo menos 44 px', async ({ page }) => {
    await page.goto('/');
    for (const link of await nav(page).getByRole('link').all()) {
      const box = (await link.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('a barra não cobre o fim do conteúdo', async ({ page }) => {
    await page.goto('/');
    const navHeight = (await nav(page).boundingBox())!.height;
    const padding = await page
      .locator('main')
      .evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
    expect(padding).toBeGreaterThanOrEqual(navHeight);
  });
});

test.describe('desktop', () => {
  test.skip(({ isMobile }) => isMobile);

  test('navegação lateral visível com as 5 seções', async ({ page }) => {
    await page.goto('/');
    await expect(nav(page)).toHaveCount(1);
    await expect(nav(page).getByRole('link')).toHaveText(LABELS);
  });
});

test('tema segue o sistema', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});
