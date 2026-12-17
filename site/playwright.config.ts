import { defineConfig, devices } from '@playwright/test';

// Screenshots of every site page for the PR visual diff (screenshots.yml), not checks. `pnpm screenshots`
// builds the site from the pinned views in e2e/views/ first, so the base and the PR render the same data.
const PORT = 4174; // not the frontend's 4173, so both can be captured on one machine

export default defineConfig({
	testDir: 'e2e',
	testMatch: '*.showcase.ts',
	// One flat folder of PNGs, named like the frontend's (`-mobile` for the phone), for screenshots.yml's publish job.
	snapshotPathTemplate: 'showcase/{arg}{ext}',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? [['github'], ['list']] : 'list',
	use: { baseURL: `http://localhost:${PORT}`, timezoneId: 'UTC', locale: 'en-US' },
	projects: [
		{
			name: 'desktop',
			use: {
				...devices['Desktop Chrome'],
				// As frontend/playwright.config.ts: a macOS UA gets the unhinted Google Fonts the phone gets, the same on every runner.
				userAgent: devices['Desktop Chrome'].userAgent.replace(
					'Windows NT 10.0; Win64; x64',
					'Macintosh; Intel Mac OS X 10_15_7'
				)
			}
		},
		{ name: 'mobile', use: { ...devices['Pixel 7'] } }
	],
	webServer: {
		// Vite directly, not `pnpm preview`: Playwright's shutdown misses pnpm's process group (frontend/playwright.config.ts).
		command: `vite preview --port ${PORT} --strictPort`,
		url: `http://localhost:${PORT}`
	}
});
