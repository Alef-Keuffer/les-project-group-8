import { expect, test } from '@playwright/test';
import { screenName, siteRoutes } from './routes.ts';

// Every prerendered page of the build, so a new route is captured without editing this file.
const routes = siteRoutes('build');
if (!routes.length)
	throw new Error('No site pages in build/: run `pnpm screenshots`, which builds first.');

// The theme follows the system's `prefers-color-scheme`, so each page is captured in both.
for (const colorScheme of ['light', 'dark'] as const) {
	test.describe(colorScheme, () => {
		test.use({ colorScheme });
		for (const route of routes) {
			test(route, async ({ page }, testInfo) => {
				// shortcut: recordings are animated GIFs, a different frame on each run; blocked until #640 gives them stills.
				await page.route('**/*.gif', (gif) => gif.abort());
				await page.goto(route);
				const mobile = testInfo.project.name === 'mobile' ? '-mobile' : '';
				await expect
					.soft(page)
					.toHaveScreenshot(`${screenName(route)}-${colorScheme}${mobile}.png`, { fullPage: true });
			});
		}

		// The home page's ledger with one line expanded in place (#639).
		test('/ with a line open', async ({ page }, testInfo) => {
			await page.route('**/*.gif', (gif) => gif.abort());
			await page.goto('/');
			const row = page.locator('details#acceptance > summary');
			if (!(await row.count())) return; // a base build from before the ledger has no such row
			await row.click();
			const mobile = testInfo.project.name === 'mobile' ? '-mobile' : '';
			await expect
				.soft(page)
				.toHaveScreenshot(`site-home-line-open-${colorScheme}${mobile}.png`, { fullPage: true });
		});

		// A rendered document's sections start collapsed; a link to one opens it (#644).
		const doc = routes.find((route) => route.startsWith('/docs/'));
		if (doc)
			test(`${doc} with a section opened by its link`, async ({ page }, testInfo) => {
				await page.goto(doc);
				const section = page.locator('article details summary h2').first();
				if (!(await section.count())) return;
				await page.goto(`${doc}#${await section.getAttribute('id')}`);
				await expect(page.locator('article details[open]').first()).toBeVisible();
				const mobile = testInfo.project.name === 'mobile' ? '-mobile' : '';
				await expect
					.soft(page)
					.toHaveScreenshot(`${screenName(doc)}-open-${colorScheme}${mobile}.png`, {
						fullPage: true
					});
			});
	});
}
