import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// The published site: python3 tools/build_web.py --only all --front app --out site
const PORT = process.env.SITE_PORT || '8789';
export default defineConfig({
  ...base,
  testDir: 'tests/site',
  use: { ...base.use, baseURL: `http://localhost:${PORT}/bolchaal-hindi/` },
  webServer: { command: `python3 tools/serve.py ${PORT} site /bolchaal-hindi`, url: `http://localhost:${PORT}/bolchaal-hindi/`, reuseExistingServer: !process.env.CI },
});
