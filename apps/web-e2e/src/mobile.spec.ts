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
    await expect(bottomNav.locator('a')).toHaveText(['Patrimoine', 'Opérations', 'Objectifs', 'Outils']);

    await page.getByTestId('bottom-navigation-tools').click();
    await page.waitForURL(/\/tools(\?|#|$)/);
    await expect(page.getByTestId('bottom-navigation-tools')).toHaveClass(/active/);

    // Every other page is one tap away from the hub, and keeps its section lit.
    await page.locator('main a[href="/allocation"]').click();
    await page.waitForURL(/\/allocation(\?|#|$)/);
    await expect(page.getByTestId('bottom-navigation-tools')).toHaveClass(/active/);
    await page.getByTestId('navigation-back').click();
    await page.waitForURL(/\/tools(\?|#|$)/);
  });

  test('key pages never overflow the viewport horizontally', async ({ page }) => {
    await login(page);

    for (const route of ['/dashboard', '/wealth', '/portfolio', '/transactions', '/goals', '/tools', '/allocation', '/tools/indicators']) {
      await page.goto(route);
      // Let the async resources render their widest content.
      await expect(page.locator('h1').first()).toBeVisible();
      expect(await pageOverflow(page), `horizontal overflow on ${route}`).toBeLessThanOrEqual(1);
    }
  });

  test('positions render as cards on a phone instead of a table scrolling sideways', async ({ page }) => {
    // Deterministic position via the same stubs as the desktop spec.
    const catalog = [
      {
        isin: 'IE00B4L5Y983', ticker: 'IWDA', name: 'iShares Core MSCI World',
        issuer: 'iShares', index: 'MSCI World', ter: 0.2, currency: 'USD',
        repli: 'Physique', distrib: 'Capitalisant', pea: false, alloc: 'Core',
      },
    ];
    const positions = [
      {
        etfIsin: 'IE00B4L5Y983', ticker: 'IWDA', name: 'iShares Core MSCI World',
        qty: 10, avgPrice: 80, invested: 800, currentPrice: 85, prevClose: 84,
      },
    ];
    await page.route('**/api/etfs', route => route.fulfill({ json: catalog }));
    await page.route('**/api/portfolio', route => route.fulfill({ json: positions }));

    await login(page);
    await page.goto('/portfolio');

    const cards = page.locator('[data-testid="positions-cards"]');
    await expect(cards.locator('ui-position-card')).toHaveCount(1);
    // The 12-column table is not shown at phone width, and nothing scrolls sideways.
    await expect(page.locator('[data-testid="positions-table"]')).toBeHidden();
    expect(await pageOverflow(page)).toBeLessThanOrEqual(1);

    // Value, gain since purchase and the labelled period variation are on the card.
    const card = cards.locator('ui-position-card').first();
    await expect(card).toContainText('IWDA');
    await expect(card).toContainText('850');
    await expect(card.locator('.metric-label').first()).toHaveText('PV latente');
    await expect(card.locator('.metric-label').nth(1)).toContainText('Var.');

    // Total stays visible and sorting stays reachable through the chips.
    await expect(cards.locator('[data-testid="positions-cards-total"]')).toBeVisible();
    const variationChip = cards.locator('.sort-chip', { hasText: 'Var.' });
    await variationChip.click();
    await expect(variationChip).toHaveAttribute('aria-pressed', 'true');

    // The detail opens from the card.
    await card.locator('button.card-button').click();
    await expect(cards.getByText("Détails de l'instrument")).toBeVisible();
    expect(await pageOverflow(page)).toBeLessThanOrEqual(1);

    // Deep link used by the dashboard strip: the same detail opens by itself.
    await page.goto('/portfolio?isin=IE00B4L5Y983');
    await expect(cards.getByText("Détails de l'instrument")).toBeVisible();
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
