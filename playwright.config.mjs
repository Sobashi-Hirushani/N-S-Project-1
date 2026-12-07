import { defineConfig } from '@playwright/test';

const browserName = process.env.PLAYWRIGHT_BROWSER ?? 'chromium';
if (!['chromium', 'firefox', 'webkit'].includes(browserName)) throw new Error('Set a supported Playwright browser.');

export default defineConfig({
  testDir: './tests',
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    browserName,
    launchOptions: browserName === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH || undefined } : {},
    ...(process.env.CHROMIUM_CHANNEL && browserName === 'chromium' && { channel: process.env.CHROMIUM_CHANNEL }),
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4173',
  },
});
