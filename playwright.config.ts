import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:4179', viewport: { width: 1280, height: 720 },
    // The first-time steps have their own test; everywhere else they have been seen.
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4179', localStorage: [{ name: 'unfold.toured', value: '1' }] }] },
  },
  webServer: { command: 'npm run preview -- --port 4179 --strictPort --host 127.0.0.1', url: 'http://127.0.0.1:4179', reuseExistingServer: false },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 }, channel: 'chrome', launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }, permissions: ['camera'] } },
    { name: 'edge', use: { ...devices['Desktop Edge'], viewport: { width: 1280, height: 720 }, channel: 'msedge' }, grepInvert: /@camera/ },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 720 } }, grepInvert: /@camera/ },
  ],
});
