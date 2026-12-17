import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { screenName, siteRoutes } from './routes.ts';

// Every prerendered page of the build, so a new route is captured without editing this file.
// The raw AI-log entries (#653) share one page shape: the first stands for them all, not dozens of captures.
const routes = siteRoutes('build').filter(
	(route, i, all) =>
		!route.includes('/ai-log/') || all.findIndex((r) => r.includes('/ai-log/')) === i
);
if (!routes.length)
	throw new Error('No site pages in build/: run `pnpm screenshots`, which builds first.');

// The theme follows the system's `prefers-color-scheme`, so each page is captured in both.
for (const colorScheme of ['light', 'dark'] as const) {
	test.describe(colorScheme, () => {
		// Reduced motion keeps every story recording on its still, so no GIF frame varies between runs.
		test.use({ colorScheme, reducedMotion: 'reduce' });
		for (const route of routes) {
			test(route, async ({ page }, testInfo) => {
				// The pinned views name real stills on GitHub; one local still keeps captures offline and stable.
				await page.route('**/stories/*.png', (still) =>
					still.fulfill({ path: 'e2e/views/still.png' })
				);
				await page.goto(route);
				// A full-page capture does not scroll, so lazy images below the fold would stay blank.
				await page.evaluate(() =>
					Promise.all(
						[...document.images].map((img) => {
							img.loading = 'eager';
							return img.decode().catch(() => {});
						})
					)
				);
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

		// The Acceptance Tests line page with a story opened from its heat cell, one AC's tests expanded (#642).
		if (routes.includes('/lines/acceptance/'))
			test('/lines/acceptance/ with a story open', async ({ page }, testInfo) => {
				await page.goto('/lines/acceptance/');
				await page.locator('.heat a.full').first().click();
				await page.locator('details[open] .ac details summary').first().click();
				const mobile = testInfo.project.name === 'mobile' ? '-mobile' : '';
				await expect
					.soft(page)
					.toHaveScreenshot(`site-lines-acceptance-open-${colorScheme}${mobile}.png`, {
						fullPage: true
					});
			});

		// The Repository health line page with a day of the PR timeline opened from its bar (#647).
		if (routes.includes('/lines/repository/'))
			test('/lines/repository/ with a day open', async ({ page }, testInfo) => {
				await page.goto('/lines/repository/');
				const bar = page.locator('.chart a.col').last();
				if (!(await bar.count())) return; // no snapshot, or no merge in the window
				await bar.click();
				const mobile = testInfo.project.name === 'mobile' ? '-mobile' : '';
				await expect
					.soft(page)
					.toHaveScreenshot(`site-lines-repository-open-${colorScheme}${mobile}.png`, {
						fullPage: true
					});
			});

		// The Repository health line page with its closed issues listed (#647).
		if (routes.includes('/lines/repository/'))
			test('/lines/repository/ with the closed issues open', async ({ page }, testInfo) => {
				await page.goto('/lines/repository/');
				const issues = page.locator('details#issues > summary');
				if (!(await issues.count())) return; // no snapshot, no closed issue, or a base build without the list
				await issues.click();
				const mobile = testInfo.project.name === 'mobile' ? '-mobile' : '';
				await expect
					.soft(page)
					.toHaveScreenshot(`site-lines-repository-issues-${colorScheme}${mobile}.png`, {
						fullPage: true
					});
			});

		// The CI/CD line page with one workflow opened to its runs from the snapshot (#654).
		if (routes.includes('/lines/ci/'))
			test('/lines/ci/ with a workflow open', async ({ page }, testInfo) => {
				await page.goto('/lines/ci/');
				await page.locator('.flows details summary').first().click();
				const mobile = testInfo.project.name === 'mobile' ? '-mobile' : '';
				await expect
					.soft(page)
					.toHaveScreenshot(`site-lines-ci-open-${colorScheme}${mobile}.png`, { fullPage: true });
			});

		// A rendered document's sections start collapsed; its contents link opens one in place (#644).
		const doc = routes.find((route) => route.startsWith('/docs/'));
		if (doc)
			test(`${doc} with a section opened by its link`, async ({ page }, testInfo) => {
				await page.goto(doc);
				const link = page.locator('nav.toc li:nth-child(2) a');
				if (!(await link.count())) return;
				await link.click();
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
