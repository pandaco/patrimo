import { defineConfig, devices } from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';
import { workspaceRoot } from '@nx/devkit';

// For CI, you may want to set BASE_URL to the deployed application.
const baseURL = process.env['BASE_URL'] || 'http://localhost:4200';
const apiURL = process.env['API_URL'] || 'http://localhost:3333';
// The E2E API runs on its own database (created by `npm run db:e2e:prepare`),
// so the tests never write into the development data.
const e2eDatabaseUrl = process.env['E2E_DATABASE_URL'] || 'postgres://patrimo:patrimo@localhost:5432/patrimo_e2e';

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
// require('dotenv').config();

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  ...nxE2EPreset(__filename, { testDir: './src' }),
  globalSetup: require.resolve('./src/global-setup'),
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    baseURL,
    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
  },
  /* Run your local dev servers before starting the tests */
  webServer: [
    {
      command: 'npx nx run web:serve',
      url: baseURL,
      reuseExistingServer: true,
      cwd: workspaceRoot,
      timeout: 120_000,
    },
    {
      command: 'npx nx run api:serve',
      url: `${apiURL}/api`,
      // Never reuse a running API: it would be the development one, on the development database.
      reuseExistingServer: false,
      env: { DATABASE_URL: e2eDatabaseUrl, FRONTEND_URL: baseURL },
      cwd: workspaceRoot,
      timeout: 120_000,
    },
  ],
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },

    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },

    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },

    // Mobile viewport (393×851, touch, Chromium engine — no extra browser
    // binary needed; engine diversity is already covered by webkit above).
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
    },
    /* {
      name: 'Mobile Safari',
      use: { ...devices['iPhone 12'] },
    }, */

    // Uncomment for branded browsers
    /* {
      name: 'Microsoft Edge',
      use: { ...devices['Desktop Edge'], channel: 'msedge' },
    },
    {
      name: 'Google Chrome',
      use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    } */
  ],
});
