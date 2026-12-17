import { defineConfig, devices } from '@playwright/test';

// e2e/run.sh starts a throwaway local Supabase and exports its URL and keys (ADR 0005).
// Without them, `vite preview` falls back to wrangler.jsonc's vars: the shared hosted project.
if (!process.env.SUPABASE_URL?.startsWith('http://127.0.0.1:')) {
	throw new Error('Run the e2e tests with `pnpm test:e2e`, which starts a local Supabase.');
}

// Not the dev ports (5001, 5173), so a running dev server is never reused.
const API_PORT = 5002;
const PORT = 4173;

// SHOWCASE=1 (or desktop) runs the showcase specs instead: screenshots of each screen for the PR visual
// diff (screenshots.yml), not checks, so the e2e suite never runs them. SHOWCASE=mobile takes
// them in a phone viewport: its own run, so it gets an empty database too and the same screens.
// SHOWCASE="desktop mobile" takes both: e2e/run.sh runs Playwright once per viewport.
const showcase = !!process.env.SHOWCASE;
const mobile = process.env.SHOWCASE === 'mobile';
// STORIES=1 runs the story specs: one recording per user story, for the GIF gallery (stories.yml).
const stories = !!process.env.STORIES;

export default defineConfig({
	testDir: 'e2e',
	testMatch: stories ? '*.story.ts' : showcase ? '*.showcase.ts' : '*.spec.ts',
	...(showcase && {
		snapshotPathTemplate: `showcase/{arg}${mobile ? '-mobile' : ''}{ext}`,
		// Apart, so the second viewport's run (e2e/run.sh) does not clear the first one's failure traces and snapshot diffs.
		outputDir: `test-results/${mobile ? 'mobile' : 'desktop'}`
	}),
	// Specs isolate their data (fresh Accounts and Pools), so their tests run in parallel; showcase and
	// story tests build on each other in one database, so they stay serial within a file.
	fullyParallel: !showcase && !stories,
	workers: process.env.CI ? 4 : undefined, // ubuntu-latest has 4 vCPUs
	forbidOnly: !!process.env.CI,
	// junit.xml, under CI only, is what e2e.yml uploads: each test's @ac tags are its `ac` properties (e2e/ac-tags.ts).
	reporter: process.env.CI ? [['github'], ['html', { open: 'never' }], ['junit', { outputFile: 'junit.xml' }]] : 'list',
	use: {
		baseURL: `http://localhost:${PORT}`,
		trace: 'retain-on-failure'
	},
	projects: [
		mobile
			? { name: 'mobile', use: { ...devices['Pixel 7'] } }
			: {
					name: 'chromium',
					use: {
						...devices['Desktop Chrome'],
						// Google Fonts serves a Windows or Linux UA a hinted Inter, whose glyph advances vary by runner;
						// a macOS UA gets the unhinted one the phone viewport already gets, the same on every runner.
						...(showcase && {
							userAgent: devices['Desktop Chrome'].userAgent.replace('Windows NT 10.0; Win64; x64', 'Macintosh; Intel Mac OS X 10_15_7')
						})
					}
				}
	],
	webServer: [
		{
			command: `flask --app app run --port ${API_PORT}`,
			cwd: '../backend',
			url: `http://127.0.0.1:${API_PORT}/api/health`
		},
		{
			// Vite directly, not `pnpm preview`: pnpm puts scripts in their own process group,
			// which Playwright's shutdown misses, and CI then hangs on the surviving vite/workerd.
			// e2e/run.sh builds once before it, for every viewport.
			command: `vite preview --port ${PORT} --strictPort`,
			url: `http://localhost:${PORT}`,
			env: { API_URL: `http://127.0.0.1:${API_PORT}` },
			timeout: 120_000
		}
	]
});
