import { defineConfig, devices } from '@playwright/test';

// Tests run against the built site in dist/ (python3 tools/build_web.py --only all), served under /bolchaal-hindi/ like GitHub Pages.
// E2E_PORT lets two checkouts run their tests at the same time without testing each other's build.
const PORT = process.env.E2E_PORT || '8788';
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/bolchaal-hindi/`, // same subpath as GitHub Pages
    trace: 'retain-on-failure',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
  webServer: { command: `python3 tools/serve.py ${PORT} dist /bolchaal-hindi`, url: `http://localhost:${PORT}/bolchaal-hindi/`, reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1366, height: 860 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
});
