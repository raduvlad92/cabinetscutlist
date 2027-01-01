import { defineConfig, devices } from '@playwright/test'

const hostedUrl = process.env.BOARDFORM_TEST_URL
const localUrl = 'http://127.0.0.1:4173'
/** BOARDFORM_SOFTWARE=1 draws without the graphics chip, as CI does: a slow picture then fails here first. */
const software = process.env.BOARDFORM_SOFTWARE ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu'] } : {}

export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  // The first step draws a lit room, which takes a software renderer (CI has no graphics card) a while.
  timeout: 60_000,
  use: { baseURL: hostedUrl ?? localUrl, channel: 'chrome', trace: 'retain-on-failure', launchOptions: software },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } }
  ],
  webServer: hostedUrl
    ? undefined
    : {
        command: `npm run ${process.env.CI ? 'preview' : 'dev'} -- --host 127.0.0.1 --port 4173 --strictPort`,
        url: localUrl,
        reuseExistingServer: !process.env.CI
      }
})
