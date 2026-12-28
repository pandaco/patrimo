import { test, expect, type Page } from '@playwright/test';

const API_URL = process.env['API_URL'] ?? 'http://localhost:3333';
const DEV_LOGIN_URL = `${API_URL}/api/auth/dev-login`;

async function navigateTo(page: Page, href: string) {
  await page.locator(`a[href="${href}"]`).filter({ visible: true }).first().click();
}

const PEA = { glyph: 'pea', label: 'PEA test', broker: 'Test', openedAt: '2024-01-01', plafond: 150000 };

/**
 * The database ships empty (no seed), so tests that need an envelope create
 * one via the API using the session + CSRF cookie set by dev-login. Call
 * after authenticating, then reload the target page so the frontend resource
 * refetches the new envelope. Codes are unique: tests run in parallel on one
 * database, and the API refuses a second account with the same code.
 */
async function createEnvelope(
  page: Page, data: Record<string, unknown> = { ...PEA, code: `PEA ${crypto.randomUUID().slice(0, 8)}` },
): Promise<string> {
  const cookies = await page.context().cookies();
  const csrf = cookies.find(c => c.name === 'patrimo_csrf')?.value ?? '';
  const response = await page.request.post(`${API_URL}/api/envelopes`, {
    headers: { 'X-CSRF-Token': csrf },
    data,
  });
  // Fail here rather than later, on a page that misses its account.
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).id;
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

  test('should simulate a withdrawal, pro rata, with the yearly allowance', async ({ page }, testInfo) => {
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);
    const label = `Assurance vie ${testInfo.project.name}`;
    const id = await createEnvelope(page, {
      code: label, glyph: 'av', label, broker: 'Test', openedAt: '2015-03-01', declaredValue: 600, declaredContributions: 400,
    });
    await page.goto(`/withdrawal?account=${id}`);

    // A third of the account is gain, so a third of the withdrawal is, and the allowance covers it.
    // Small amounts: the other tests read the total of the same database.
    await page.getByTestId('withdrawal-amount').fill('300');
    await expect(page.getByTestId('withdrawal-steps')).toContainText(/33,33\s% × 300\s€/);
    await expect(page.getByTestId('withdrawal-net')).toHaveText(/^300,00\s€$/);
    await expect(page.getByTestId('withdrawal-allowance')).toContainText(/utilise 100\s€ sur 4\s600\s€/);
  });

  test('should never call a third-party host', async ({ page, baseURL }) => {
    const urls: string[] = [];
    page.on('request', request => urls.push(request.url()));
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);
    await expect(page.getByRole('button', { name: 'Ajouter' }).first()).toBeVisible();
    expect(urls.filter(url => isForeign(url, [baseURL as string, API_URL]))).toEqual([]);
  });

  test('should open every page of the menu, each with its content', async ({ page }) => {
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);
    for (const [route, testId] of [
      ['/invest', 'invest-page'], ['/withdrawal', 'withdrawal-page'], ['/analysis', 'market-comparison'], ['/goals', 'future'],
      ['/report', 'report-page'], ['/help', 'help-page'],
      ['/settings/general', 'reminder-settings'], ['/settings/funds', 'funds'], ['/settings/activity', 'activity'],
    ] as const) {
      await page.goto(route);
      await expect(page.getByTestId(testId), route).toBeVisible();
    }
  });

  test('should send every former address to the page that replaced it', async ({ page }) => {
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);
    for (const [former, current] of [
      ['/portfolio', '/dashboard'], ['/wealth', '/dashboard'], ['/tools', '/dashboard'], ['/allocation', '/invest'],
      ['/tools/dca', '/invest'], ['/performance', '/analysis'], ['/tools/analyses/indicators', '/analysis'],
      ['/tools/projection', '/goals'], ['/tools/alerts', '/settings/general'], ['/alerts', '/settings/general'], ['/tools/glossary', '/help'], ['/nowhere', '/dashboard'],
    ] as const) {
      await page.goto(former);
      await expect(page, former).toHaveURL(new RegExp(`${current}$`));
    }
  });

  test('should keep the CSV import and export one click away', async ({ page }) => {
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);
    await navigateTo(page, '/transactions');
    await page.getByText('Fichier CSV').click();
    await expect(page.getByRole('button', { name: 'Importer' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Exporter' })).toBeVisible();
  });

  test('should open an account from its address, then delete it in two steps', async ({ page }, testInfo) => {
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);
    const label = `CTO ${testInfo.project.name}`;
    const id = await createEnvelope(page, { code: label, glyph: 'cto', label, broker: 'Test', openedAt: '2024-01-01', declaredValue: 1000 });

    await page.goto(`/wealth/${id}`);
    const panel = page.getByTestId('holding-panel');
    await expect(panel.locator('#holding-title')).toHaveText(label);
    await expect(page).toHaveURL(/\/dashboard$/);
    await panel.getByRole('button', { name: 'Modifier' }).click();
    await page.getByTestId('env-delete').click();
    await expect(page.getByTestId('env-delete-warning')).toContainText(label);
    await page.getByTestId('env-delete-confirm').click();
    await expect(page.getByTestId('home-holdings').getByRole('button', { name: label })).toHaveCount(0);
  });

  test('should ask how to split the money, then propose what to pay in and buy', async ({ page }) => {
    const unique = crypto.randomUUID().slice(0, 8);
    const pea = `PEA ${unique}`;
    const lifeInsurance = `Assurance vie ${unique}`;
    await page.route('**/api/etfs', route => route.fulfill({ json: [
      { isin: 'FR0011550185', ticker: 'ESE', name: 'BNP S&P 500', issuer: 'BNP', index: 'S&P 500', ter: 0.12, currency: 'EUR', repli: '', distrib: 'Capitalisant', pea: true, alloc: 'Core', assetType: 'stocks' },
      { isin: 'FR0013412020', ticker: 'PAEEM', name: 'Amundi Emergents', issuer: 'Amundi', index: 'MSCI EM', ter: 0.2, currency: 'EUR', repli: '', distrib: 'Capitalisant', pea: true, alloc: 'Satellite', assetType: 'stocks' },
    ] }));
    await page.route('**/api/portfolio', route => route.fulfill({ json: [
      { etfIsin: 'FR0011550185', ticker: 'ESE', name: 'BNP S&P 500', qty: 30, avgPrice: 25, invested: 750, currentPrice: 30, prevClose: 30 },
      { etfIsin: 'FR0013412020', ticker: 'PAEEM', name: 'Amundi Emergents', qty: 1, avgPrice: 25, invested: 25, currentPrice: 25, prevClose: 25 },
    ] }));
    // Les préférences sont communes à tous les tests : celles-ci restent dans la page.
    let preferences: Record<string, unknown> = {
      monthlyTarget: 300, horizonYears: 20, displayCurrency: 'EUR', benchmarkIsin: 'FR0010261198', onboardingDone: true, allocationTargets: null,
    };
    await page.route('**/api/users/me/preferences', route => {
      if (route.request().method() === 'PUT') preferences = { ...preferences, ...route.request().postDataJSON() };
      return route.fulfill({ json: preferences });
    });
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);
    await createEnvelope(page, { code: pea, glyph: 'pea', label: pea, broker: 'Fortuneo', openedAt: '2024-01-01' });
    await createEnvelope(page, { code: lifeInsurance, glyph: 'av', label: lifeInsurance, broker: 'Linxea', openedAt: '2024-01-01' });

    await page.goto('/invest');
    const wizard = page.getByTestId('split-wizard');
    const question = wizard.getByRole('heading');
    const next = page.getByTestId('wizard-next');

    await expect(question).toHaveText('Sur quels comptes veux-tu investir ?');
    for (const account of await wizard.getByRole('listitem').all()) {
      await account.getByRole('checkbox').setChecked((await account.innerText()).includes(unique));
    }
    await next.click();

    await expect(question).toHaveText('Quelle part pour chaque compte ?');
    await wizard.getByLabel(lifeInsurance).fill('30');
    // Avec deux comptes, l'autre part se complète.
    await expect(wizard.getByLabel(pea)).toHaveValue('70');
    await next.click();

    // À valeur égale, les comptes se suivent par ordre alphabétique.
    await expect(question).toContainText(`Que mettre dans ${lifeInsurance} ?`);
    await expect(wizard.getByRole('spinbutton', { name: 'Fonds euros' })).toHaveValue('100');
    await next.click();

    await expect(question).toContainText(`Que mettre dans ${pea} ?`);
    await expect(next).toBeDisabled();
    await wizard.getByLabel('Ajouter un fonds').selectOption({ label: 'BNP S&P 500' });
    await wizard.getByLabel('Ajouter un fonds').selectOption({ label: 'Amundi Emergents' });
    await wizard.getByRole('spinbutton', { name: 'Amundi Emergents' }).fill('30');
    await expect(wizard.getByRole('spinbutton', { name: 'BNP S&P 500' })).toHaveValue('70');
    await next.click();

    await expect(question).toHaveText('Combien veux-tu investir cette fois ?');
    await page.getByTestId('wizard-amount').fill('1000');
    await next.click();

    const plans = page.getByTestId('invest-plan');
    await expect(plans).toHaveCount(2);
    const orders = plans.filter({ hasText: pea }).getByRole('listitem');
    await expect(orders.filter({ hasText: 'Verser' })).toContainText('700');
    await expect(orders.filter({ hasText: 'S&P 500' })).toContainText('16 parts');
    await expect(orders.filter({ hasText: 'Emergents' })).toContainText('8 parts');
    await expect(plans.filter({ hasText: lifeInsurance })).toContainText('300');

    await orders.filter({ hasText: 'Emergents' }).getByRole('button').click();
    await expect(page.getByTestId('entry-dialog')).toBeVisible();
    await expect(page.getByTestId('entry-dialog')).toContainText('Amundi Emergents');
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
    const envelopeId = await createEnvelope(page);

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
    // The default account may belong to a parallel test that is about to delete it.
    await dialog.getByLabel('Compte').selectOption(envelopeId);
    await page.getByTestId('entry-amount').fill('1250');
    await page.getByTestId('entry-save').click();

    await expect(dialog).toBeHidden();
    await expect(count).toHaveText(String(initialCount + 1));
  });

  test('should ask for fresh prices from the settings and say when it is done', async ({ page }) => {
    let cleared = false;
    await page.route('**/api/portfolio/cache', route => {
      cleared = true;
      return route.fulfill({ status: 204 });
    });
    await page.goto(DEV_LOGIN_URL);
    await page.waitForURL(/\/dashboard(\?|#|$)/);
    await page.goto('/settings');
    await page.getByRole('main').getByTestId('refresh-prices').click();
    await expect(page.getByText('Cours actualisés.')).toBeVisible();
    expect(cleared).toBe(true);
  });
});
