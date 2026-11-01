import { request } from '@playwright/test';

const API_URL = process.env['API_URL'] ?? 'http://localhost:3333';

/**
 * The E2E database is recreated empty (`npm run db:e2e:prepare`), so a fresh
 * dev user would land on the onboarding flow and an empty dashboard. Give the
 * user what the specs assume: onboarding done and one envelope. Idempotent: a
 * second run on the same database simply finds both already there.
 */
export default async function globalSetup(): Promise<void> {
  const api = await request.newContext({ baseURL: API_URL });
  try {
    // The 302 to the frontend is irrelevant, only the session cookies matter.
    await api.get('/api/auth/dev-login', { maxRedirects: 0 });
    await api.get('/api/auth/me');
    const csrf = (await api.storageState()).cookies.find(cookie => cookie.name === 'patrimo_csrf')?.value ?? '';
    const headers = { 'X-CSRF-Token': csrf };

    await api.put('/api/users/me/preferences', { headers, data: { onboardingDone: true } });
    await api.post('/api/envelopes', {
      headers,
      data: { code: 'PEA', glyph: 'pea', label: 'PEA test', broker: 'Test', openedAt: '2024-01-01', plafond: 150000 },
    });
  } finally {
    await api.dispose();
  }
}
