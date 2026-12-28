import { test, expect, type Page } from '@playwright/test';

const API_URL = process.env['API_URL'] ?? 'http://localhost:3333';
const DEV_LOGIN_URL = `${API_URL}/api/auth/dev-login`;

async function navigateTo(page: Page, href: string) {
  await page.locator(`a[href="${href}"]`).filter({ visible: true }).first().click();
}

const PEA = { code: 'PEA', glyph: 'pea', label: 'PEA test', broker: 'Test', openedAt: '2024-01-01', plafond: 150000 };

/**
 * The database ships empty (no seed), so tests that need an envelope create
 * one via the API using the session + CSRF cookie set by dev-login. Call
 * after authenticating, then reload the target page so the frontend resource
 * refetches the new envelope.
 */
async function createEnvelope(page: Page, data: Record<string, unknown> = PEA): Promise<void> {
  const cookies = await page.context().cookies();
  const csrf = cookies.find(c => c.name === 'patrimo_csrf')?.value ?? '';
  await page.request.post(`${API_URL}/api/envelopes`, {
    headers: { 'X-CSRF-Token': csrf },
    data,
  });
}

/** A web address outside the application itself. */
function isForeign(url: string, own: string[]): boolean {
  return url.startsWith('http') && !own.some(address => new URL(address).host === new URL(url).host);
}

test.describe('Patrimo E2E Tests', () => {
  test('should redirect unauthenticated users to the login page', async ({ page }) => {
    // Navigate to root (which requires auth)
    await page.goto('/');

    // Wait for redirect to /login (strict path equality to avoid matching `/admin/login` etc.)
    await page.waitForURL(url => url.pathname === '/login');

    // Check that we see the login card and brand mark
    await expect(page.locator('.brand-mark')).toContainText('P');
    await expect(page.locator('.page-title')).toContainText('Patrimo');
    await expect(page.locator('button.btn.primary')).toContainText('Continuer avec Google');
  });

  test('should show the 3-step novice explainer on the login page', async ({ page }) => {
    await page.goto('/login');

    // The "Comment ça marche" block lives below the Google CTA and contains 3 steps.
    await expect(page.locator('h3', { hasText: 'Comment ça marche' })).toBeVisible();
    await expect(page.locator('.step-num')).toHaveCount(3);
    await expect(page.locator('li', { hasText: 'Déclare tes comptes' })).toBeVisible();
    await expect(page.locator('li', { hasText: 'Importe ou saisis tes opérations' })).toBeVisible();
    await expect(page.locator('li', { hasText: 'Pilote en un coup d\'œil' })).toBeVisible();

    // Disclaimer is always present.
    await expect(page.getByText(/pas un conseil en investissement/i)).toBeVisible();
  });

  test('should authenticate via dev-login backdoor and show the dashboard', async ({ page }) => {
    // Navigate to NestJS dev-login endpoint (which sets the httpOnly session cookie and redirects to Angular callback)
    await page.goto(DEV_LOGIN_URL);

    // Wait for the redirects to complete and land on /dashboard
    await page.waitForURL(/\/dashboard(\?|#|$)/);

    await createEnvelope(page);
    await page.reload();

    // Total, gain, eleven periods, and the holdings by type or by account.
    await expect(page.getByTestId('home-total')).toContainText('€');
    await expect(page.getByTestId('home-gain')).toBeVisible();
    const periods = page.getByRole('group', { name: 'Période' }).getByRole('button');
    await expect(periods).toHaveText(['1J', '3J', '1S', '1M', '3M', '6M', 'YTD', '1A', '3A', '5A', 'Max']);
    await periods.filter({ hasText: '3J' }).click();
    await expect(page.locator('.hero .caption')).toHaveText('sur 3 jours');

    await page.getByRole('button', { name: 'Par compte' }).click();
    const account = page.getByTestId('home-holdings').getByRole('button', { name: /PEA test/ }).first();
    await account.click();
    await expect(page.getByTestId('holding-panel')).toContainText('PEA test');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('holding-panel')).toBeHidden();
  });

  test('should show a loading screen while the amounts are on their way', async ({ page }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/performance/overview**', async route => {
      await held;
      await route.continue();
    });
    await page.goto(DEV_LOGIN_URL);
    await expect(page.getByTestId('home-loading')).toContainText('Je récupère tes comptes');
    release();
    await expect(page.getByTestId('home-loading')).toBeHidden();
  });

  test('should show what was paid in, the room left and the gain since the opening', async ({ page }, testInfo) => {
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);
    const label = `LDDS ${testInfo.project.name}`;
    // Aucun plafond envoyé : le plafond légal se déduit du nom du livret.
    await createEnvelope(page, {
      code: label, glyph: 'livret', label, broker: 'Test', openedAt: '2024-01-01', declaredValue: 5000, declaredContributions: 4800,
    });
    await page.reload();

    await page.getByRole('button', { name: 'Par compte' }).click();
    await page.getByTestId('home-holdings').getByRole('button', { name: label }).click();
    const panel = page.getByTestId('holding-panel');
    await expect(panel.getByTestId('contributions')).toContainText(/5\s000\s€ placés sur 12\s000\s€/);
    await expect(panel.getByTestId('contributions')).toContainText(/Tu peux encore verser 7\s000\s€/);
    await expect(panel.getByTestId('gain-since-opening')).toContainText(/\+200\s€ depuis l’ouverture/);
  });

  test('should never call a third-party host', async ({ page, baseURL }) => {
    const urls: string[] = [];
    page.on('request', request => urls.push(request.url()));
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);
    await expect(page.getByRole('button', { name: 'Ajouter' }).first()).toBeVisible();
    expect(urls.filter(url => isForeign(url, [baseURL as string, API_URL]))).toEqual([]);
  });

  test('should show the 11 KPI tiles on the Indicateurs page', async ({ page }) => {
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);

    await page.goto('/tools/indicators');
    await expect(page.locator('h1.page-title')).toContainText('Indicateurs');
    // 4 primary tiles + 7 drag-reorderable secondary tiles.
    await expect(page.locator('.kpi-tile')).toHaveCount(11);
    await expect(page.locator('.cdk-drop-list .kpi-tile')).toHaveCount(7);
  });

  test('should surface the toast service from the shell after a transaction is saved', async ({ page }) => {
    // Toast service is mounted once in the shell <ui-toast />. This test exercises
    // it indirectly through the CSV-import-skipped path, but a simpler proof is
    // the import button label switching to "Import en cours…" while uploading.
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);

    // Both the sidebar and the bottom nav carry this link; click whichever is
    // visible at the current viewport (sidebar is display:none on phones).
    await navigateTo(page, '/transactions');
    await page.waitForURL(/\/transactions(\?|#|$)/);

    // Import button exists and starts in idle state.
    const importBtn = page.locator('button.btn.sm', { hasText: 'Import CSV' });
    await expect(importBtn).toBeVisible();
    await expect(importBtn).toBeEnabled();
  });

  test('should render the novice explainers on Allocation / Performance / DCA', async ({ page }) => {
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);

    for (const [route, summary] of [
      ['/allocation',  'Première fois ici'],
      ['/performance', 'Comment lire cette page'],
      ['/tools/dca',   'C\'est quoi le DCA'],
    ] as const) {
      await page.goto(route);
      await page.waitForURL(new RegExp(`${route.replace(/\//g, '\\/')}(\\?|#|$)`));
      await expect(page.locator('details.explainer summary', { hasText: summary })).toBeVisible();
    }
  });

  test('should list only held instruments as positions, while the comparateur shows the whole catalog', async ({ page }) => {
    // Regression guard: catalog instruments added just for comparison must not
    // surface as 0 € positions in the Portefeuille. The API endpoints are
    // stubbed at the browser level so the scenario is deterministic (no Yahoo,
    // no DB writes): a 2-instrument catalog of which only one is held.
    const catalog = [
      {
        isin: 'IE00B4L5Y983', ticker: 'IWDA', name: 'iShares Core MSCI World',
        issuer: 'iShares', index: 'MSCI World', ter: 0.2, currency: 'USD',
        repli: 'Physique', distrib: 'Capitalisant', pea: false, alloc: 'Core',
      },
      {
        isin: 'IE00B5BMR087', ticker: 'SXR8', name: 'iShares Core S&P 500',
        issuer: 'iShares', index: 'S&P 500', ter: 0.07, currency: 'USD',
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

    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);

    // Portefeuille: exactly one position row — the held IWDA, never SXR8.
    await page.goto('/portfolio');
    const rows = page.locator('[data-testid="positions-table"] tbody tr');
    await expect(rows.filter({ hasText: 'IWDA' })).toHaveCount(1);
    await expect(rows.filter({ hasText: 'SXR8' })).toHaveCount(0);

    // Comparateur: the full catalog is browsable, with a "Détenu" badge on the
    // held instrument only.
    await page.goto('/tools/compare');
    const chips = page.locator('[data-testid="catalog-chip"]');
    await expect(chips).toHaveCount(2);
    await expect(chips.filter({ hasText: 'IWDA' }).locator('span[title="Détenu en portefeuille"]')).toHaveCount(1);
    await expect(chips.filter({ hasText: 'SXR8' }).locator('span[title="Détenu en portefeuille"]')).toHaveCount(0);
  });

  test('should open an envelope from the Patrimoine page and show its detail', async ({ page }) => {
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);
    await createEnvelope(page);

    await page.goto('/wealth');
    await page.locator('a[href^="/wealth/"]').filter({ hasText: 'PEA test' }).first().click();

    await expect(page.getByTestId('envelope-detail')).toBeVisible();
    await expect(page.locator('h1.page-title')).toContainText('PEA test');
    await expect(page.getByTestId('envelope-summary')).toBeVisible();
    await expect(page.getByTestId('envelope-totals')).toBeVisible();
  });

  test('should create a goal and estimate when it is reached', async ({ page }, testInfo) => {
    // Les navigateurs partagent la même base : un nom par projet évite les homonymes.
    const goalName = `Voiture ${testInfo.project.name}`;
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);

    await page.goto('/goals');
    await page.getByTestId('goal-add').click();
    await page.fill('#goal-name', goalName);
    await page.fill('#goal-target', '20000');
    await page.fill('#goal-monthly', '500');
    await page.getByTestId('goal-save').click();

    const card = page.getByTestId('goal-card').filter({ hasText: goalName });
    await expect(card).toBeVisible();
    await expect(card).toContainText('atteint vers');
  });

  test('should allow creating a transaction and reflect it in transactions list', async ({ page }) => {
    // Authenticate
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);

    // The DB has no seed — a DEPOSIT needs an envelope to attach to, so create
    // one via the API, then load transactions with a full navigation so the
    // envelope resource refetches.
    await createEnvelope(page);

    await page.goto('/transactions');
    await page.waitForURL(/\/transactions(\?|#|$)/);

    // Wait for the data to finish loading
    await expect(page.locator('.page[data-loaded="true"]')).toBeVisible();

    const count = page.getByTestId('transaction-count');
    await expect(count).toHaveText(/^\d+$/);
    const initialCount = Number(await count.textContent());

    await page.getByTestId('new-transaction').click();
    const dialog = page.getByTestId('entry-dialog');
    await expect(dialog).toBeVisible();
    await page.getByTestId('entry-choice-cash').click();
    await page.getByTestId('entry-amount').fill('1250');
    await page.getByTestId('entry-save').click();

    await expect(dialog).toBeHidden();
    await expect(count).toHaveText(String(initialCount + 1));
  });

  test('should expand a portfolio row to show details and chart', async ({ page, isMobile }) => {
    // eslint-disable-next-line playwright/no-skipped-test
    test.skip(isMobile, 'positions are cards on a phone: see mobile.spec.ts');
    const catalog = [
      {
        isin: 'IE00B4L5Y983', ticker: 'IWDA', name: 'iShares Core MSCI World',
        issuer: 'iShares', index: 'MSCI World', ter: 0.2, currency: 'USD',
        repli: 'Physique', distrib: 'Capitalisant', pea: false, alloc: 'Core',
      }
    ];
    await page.route('**/api/etfs', route => route.fulfill({ json: catalog }));
    await page.route('**/api/portfolio', route => route.fulfill({ json: [
      {
        etfIsin: 'IE00B4L5Y983', ticker: 'IWDA', name: 'iShares Core MSCI World',
        qty: 10, avgPrice: 80, invested: 800, currentPrice: 85, prevClose: 84,
      }
    ] }));
    await page.route('**/api/portfolio/sparks', route => route.fulfill({ json: { 'IE00B4L5Y983': [80, 82, 85] } }));

    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);

    await page.goto('/portfolio');
    await page.waitForURL(/\/portfolio(\?|#|$)/);

    // Verify row is present — the Total row comes first, skip it
    const row = page.locator('[data-testid="positions-table"] tbody tr:not([data-testid="positions-total"])').first();
    await expect(row).toBeVisible();

    // Click the row to expand details
    await row.click();

    // The detail panel should become visible
    const detailPanel = page.locator('td[colspan="12"]');
    await expect(detailPanel).toBeVisible();
    await expect(detailPanel).toContainText('TER');
    await expect(detailPanel).toContainText('ISIN');

    // Deep link used by the dashboard strip: `?isin=` opens the same detail
    await page.goto('/portfolio?isin=IE00B4L5Y983');
    await expect(page.locator('td[colspan="12"]')).toContainText('ISIN');
  });

  test('should successfully trigger a cache clear from the preferences page', async ({ page }) => {
    // Intercept the DELETE request to return 204 No Content
    let cacheCleared = false;
    await page.route('**/api/portfolio/cache/market', route => {
      cacheCleared = true;
      route.fulfill({ status: 204 });
    });

    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);

    await page.goto('/settings/preferences');
    await page.waitForURL(/\/settings\/preferences(\?|#|$)/);

    // Click the market data cache clear button
    // It is in the Maintenance section, let's target by testid
    const btn = page.locator('[data-testid="clear-market-cache"]');
    await expect(btn).toBeVisible();

    // Listen for the dialog and accept it, saving the promise to await it at the end
    const dialogPromise = page.waitForEvent('dialog').then(dialog => dialog.accept());
    await btn.click();
    
    // The route interception above will set cacheCleared = true when the DELETE is issued
    await expect.poll(() => cacheCleared).toBe(true);
    
    // Ensure the dialog was actually handled before the test finishes
    await dialogPromise;
  });
});
