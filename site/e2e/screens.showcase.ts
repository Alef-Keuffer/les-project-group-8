import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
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

		// House components (#645): a collapsed test-id list opened, and a diagram zoomed full screen.
		const states = [
			{ name: 'tests', marker: 'class="tests"', open: 'article details.tests > summary' },
			{ name: 'zoom', marker: 'class="zoom"', open: 'article button.zoom' }
		];
		for (const { name, marker, open } of states) {
			const route = routes.find(
				(r) =>
					r.startsWith('/docs/') && readFileSync(`build${r}index.html`, 'utf8').includes(marker)
			);
			if (route)
				test(`${route} with ${name} opened`, async ({ page }, testInfo) => {
					await page.goto(route);
					const trigger = page.locator(open).first();
					if (!(await trigger.count())) return;
					// The section around it starts collapsed.
					await trigger.evaluate((el) => {
						for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null)
							d.open = true;
					});
					await trigger.click();
					const mobile = testInfo.project.name === 'mobile' ? '-mobile' : '';
					await expect
						.soft(page)
						.toHaveScreenshot(`${screenName(route)}-${name}-${colorScheme}${mobile}.png`, {
							fullPage: name === 'tests'
						});
				});
		}
	});
}
