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
	});
}
