import { test, expect, type Page } from '@playwright/test';

const API_URL = process.env['API_URL'] ?? 'http://localhost:3333';
const DEV_LOGIN_URL = `${API_URL}/api/auth/dev-login`;

/** Horizontal overflow of the page itself (scrolling wrappers don't count). */
async function pageOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

async function login(page: Page): Promise<void> {
  await page.goto(DEV_LOGIN_URL);
  await page.waitForURL(/\/dashboard(\?|#|$)/);
}

test.describe('Mobile shell & responsive smoke', () => {
  // eslint-disable-next-line playwright/no-skipped-test
  test.skip(({ isMobile }) => !isMobile, 'mobile viewport only');

  test('bottom nav is visible and navigates', async ({ page }) => {
    await login(page);

    const bottomNav = page.locator('.bottom-nav');
    await expect(bottomNav).toBeVisible();
    await expect(bottomNav.locator('a')).toHaveText(['Patrimoine', 'Opérations', 'Investir', 'Retirer', 'Analyse', 'Objectifs']);

    await page.getByTestId('bottom-navigation-analysis').click();
    await page.waitForURL(/\/analysis(\?|#|$)/);
    await expect(page.getByTestId('bottom-navigation-analysis')).toHaveClass(/active/);

    // Le bilan s'ouvre depuis Analyse, garde sa section allumée et sait revenir.
    await page.getByRole('link', { name: 'Bilan à imprimer' }).click();
    await page.waitForURL(/\/report(\?|#|$)/);
    await expect(page.getByTestId('bottom-navigation-analysis')).toHaveClass(/active/);
    await page.getByTestId('navigation-back').click();
    await page.waitForURL(/\/analysis(\?|#|$)/);
  });

  test('key pages never overflow the viewport horizontally', async ({ page }) => {
    await login(page);

    for (const route of ['/dashboard', '/transactions', '/invest', '/withdrawal', '/analysis', '/goals', '/report', '/help', '/settings/general', '/settings/funds']) {
      await page.goto(route);
      // Let the async resources render their widest content.
      await expect(page.locator('h1').first()).toBeVisible();
      expect(await pageOverflow(page), `horizontal overflow on ${route}`).toBeLessThanOrEqual(1);
    }
  });

  test('settings, search and help stay reachable without the side menu', async ({ page }) => {
    await login(page);
    const topbar = page.locator('.topbar');
    await topbar.getByTestId('user-menu-trigger').click();
    await expect(topbar.getByTestId('global-search-trigger')).toBeVisible();
    await expect(topbar.getByTestId('user-menu-help')).toBeVisible();
    expect(await pageOverflow(page)).toBeLessThanOrEqual(1);
    await topbar.getByTestId('user-menu-settings').click();
    await page.waitForURL(/\/settings\/general(\?|#|$)/);
    await expect(page.getByTestId('reminder-settings')).toBeVisible();
  });

  test('the entry dialog fits the viewport', async ({ page }) => {
    await login(page);
    await page.goto('/transactions');

    await page.getByTestId('new-transaction').click();
    const dialog = page.getByTestId('entry-dialog');
    await expect(dialog).toBeVisible();

    const viewport = page.viewportSize() as { width: number; height: number };
    const box = (await dialog.boundingBox()) as { width: number; height: number };
    expect(box.width).toBeLessThanOrEqual(viewport.width);
    expect(await pageOverflow(page)).toBeLessThanOrEqual(1);
  });
});
