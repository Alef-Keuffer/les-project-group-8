import { expect, test } from './ac-tags.ts';
import type { Browser, Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import { closePool, createPool, join } from './pool.ts';
import { logInAsNewUser } from './seed.ts';

// US39: See My Pools and Explore on home. Every test shares one database, so each checks only its own Pools.

async function person(browser: Browser): Promise<Page> {
	const page = await (await browser.newContext()).newPage();
	await logInAsNewUser(page);
	return page;
}

const unique = (prefix: string) => `${prefix} ${crypto.randomUUID().slice(0, 8)}`;

/** Ana created an open listed Pool and a closed unlisted one, and joined Ben's unlisted Pool; Ben also has a listed one. */
async function pools(browser: Browser) {
	const names = {
		anaOpen: unique('Ana open'),
		anaClosed: unique('Ana closed'),
		benSecret: unique('Ben secret'),
		benListed: unique('Ben listed')
	};
	const ben = await person(browser);
	const benSecret = await createPool(ben, names.benSecret, '', { listed: false });
	await createPool(ben, names.benListed, '', { listed: true });
	const ana = await person(browser);
	await join(ana, benSecret);
	await closePool(await createPool(ana, names.anaClosed, '', { listed: false }));
	await createPool(ana, names.anaOpen, '', { listed: true });
	return { ana, names };
}

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

async function pick(page: Page, group: string, choice: string): Promise<void> {
	const link = page.getByRole('navigation', { name: group }).getByRole('link', { name: choice, exact: true });
	await link.click();
	// The choice is marked current once the new list renders; `shown` counts without retrying.
	await expect(link).toHaveAttribute('aria-current', /^(page|true)$/);
}

/** Which of `names` the list shows, in their given order. */
async function shown(page: Page, names: string[]): Promise<string[]> {
	const visible: string[] = [];
	for (const name of names) {
		if (await page.getByRole('heading', { name, exact: true, level: 2 }).count()) visible.push(name);
	}
	return visible;
}

test('39.1, 39.5 My Pools opens first, with the Pools I created or joined, filtered by role', { tag: ['@ac:39.1', '@ac:39.5'] }, async ({ browser }) => {
	const { ana, names } = await pools(browser);
	const all = Object.values(names);
	await open(ana, '/');
	await expect(ana.getByRole('link', { name: 'My Pools' })).toHaveAttribute('aria-current', 'page');
	await expect(ana.getByRole('heading', { name: names.anaOpen, level: 2 })).toBeVisible();
	expect(await shown(ana, all)).toEqual([names.anaOpen, names.anaClosed, names.benSecret]);

	await pick(ana, 'Role', 'Created by me');
	await expect(ana.getByRole('heading', { name: names.benSecret, level: 2 })).toHaveCount(0);
	expect(await shown(ana, all)).toEqual([names.anaOpen, names.anaClosed]);

	await pick(ana, 'Role', 'Joined');
	await expect(ana.getByRole('heading', { name: names.benSecret, level: 2 })).toBeVisible();
	expect(await shown(ana, all)).toEqual([names.benSecret]);
});

test('39.2, 39.3 Explore holds listed Pools only, and is all a logged-out visitor sees', { tag: ['@ac:39.2', '@ac:39.3'] }, async ({ browser, page }) => {
	const { ana, names } = await pools(browser);
	const all = Object.values(names);
	await open(ana, '/');
	await pick(ana, 'Pool tabs', 'Explore');
	await expect(ana.getByRole('heading', { name: names.benListed, level: 2 })).toBeVisible();
	expect(await shown(ana, all)).toEqual([names.anaOpen, names.benListed]);

	await open(page, '/');
	await expect(page.getByRole('heading', { name: names.benListed, level: 2 })).toBeVisible();
	await expect(page.getByRole('navigation', { name: 'Pool tabs' })).toHaveCount(0);
	expect(await shown(page, all)).toEqual([names.anaOpen, names.benListed]);
});

test('39.4 Open, Closed and All filter either tab, and survive a reload', { tag: '@ac:39.4' }, async ({ browser }) => {
	const { ana, names } = await pools(browser);
	const all = Object.values(names);
	await open(ana, '/');
	await pick(ana, 'Status', 'Closed');
	await expect(ana.getByRole('heading', { name: names.anaOpen, level: 2 })).toHaveCount(0);
	expect(await shown(ana, all)).toEqual([names.anaClosed]);
	await ana.reload();
	await waitForHydration(ana);
	await expect(ana.getByRole('link', { name: 'Closed', exact: true })).toHaveAttribute('aria-current', 'true');
	expect(await shown(ana, all)).toEqual([names.anaClosed]);

	await pick(ana, 'Status', 'Open');
	await expect(ana.getByRole('heading', { name: names.anaClosed, level: 2 })).toHaveCount(0);
	expect(await shown(ana, all)).toEqual([names.anaOpen, names.benSecret]);

	await pick(ana, 'Pool tabs', 'Explore');
	await expect(ana.getByRole('heading', { name: names.benListed, level: 2 })).toBeVisible();
	await expect(ana.getByRole('link', { name: 'Open', exact: true })).toHaveAttribute('aria-current', 'true');
	expect(await shown(ana, all)).toEqual([names.anaOpen, names.benListed]);
});

test('status and role chips filter client-side with URL sync and browser history, while tab switches load from server (#521)', { annotation: { type: 'no-ac', description: 'guards client-side filtering and history (#521); AC 39.4 has its own test' } }, async ({ browser }) => {
	const { ana, names } = await pools(browser);
	const all = Object.values(names);
	await open(ana, '/');
	await expect(ana.getByRole('heading', { name: names.anaOpen, level: 2 })).toBeVisible();

	const statusNav = ana.getByRole('navigation', { name: 'Status' });
	await expect(statusNav.getByRole('link', { name: 'Open', exact: true })).toContainText('2');
	await expect(statusNav.getByRole('link', { name: 'Closed', exact: true })).toContainText('1');
	await expect(statusNav.getByRole('link', { name: 'All', exact: true })).toContainText('3');

	const dataRequests: string[] = [];
	const onRequest = (req: { url(): string }) => {
		const url = req.url();
		if (url.includes('__data.json') || url.includes('/api/pools')) {
			dataRequests.push(url);
		}
	};
	ana.on('request', onRequest);

	await pick(ana, 'Status', 'Closed');
	await expect(ana).toHaveURL(/\/\?status=closed$/);
	expect(await shown(ana, all)).toEqual([names.anaClosed]);

	await pick(ana, 'Role', 'Created by me');
	await expect(ana).toHaveURL(/\/\?status=closed&role=created$/);
	await expect(statusNav.getByRole('link', { name: 'Open', exact: true })).toContainText('1');
	await expect(statusNav.getByRole('link', { name: 'Closed', exact: true })).toContainText('1');
	await expect(statusNav.getByRole('link', { name: 'All', exact: true })).toContainText('2');
	expect(await shown(ana, all)).toEqual([names.anaClosed]);

	await pick(ana, 'Status', 'All');
	await expect(ana).toHaveURL(/\/\?role=created$/);
	expect(await shown(ana, all)).toEqual([names.anaOpen, names.anaClosed]);

	await pick(ana, 'Role', 'Joined');
	await expect(ana).toHaveURL(/\/\?role=joined$/);
	await expect(statusNav.getByRole('link', { name: 'Open', exact: true })).toContainText('1');
	await expect(statusNav.getByRole('link', { name: 'Closed', exact: true })).toContainText('0');
	await expect(statusNav.getByRole('link', { name: 'All', exact: true })).toContainText('1');
	expect(await shown(ana, all)).toEqual([names.benSecret]);

	await pick(ana, 'Status', 'Open');
	await expect(ana).toHaveURL(/\/\?status=open&role=joined$/);
	expect(await shown(ana, all)).toEqual([names.benSecret]);

	// Browser back and forward restore previous selections without hitting the server.
	await ana.goBack();
	await expect(ana).toHaveURL(/\/\?role=joined$/);
	await expect(ana.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: 'All', exact: true })).toHaveAttribute('aria-current', 'true');
	await expect(ana.getByRole('navigation', { name: 'Role' }).getByRole('link', { name: 'Joined', exact: true })).toHaveAttribute('aria-current', 'true');
	expect(await shown(ana, all)).toEqual([names.benSecret]);

	await ana.goBack();
	await expect(ana).toHaveURL(/\/\?role=created$/);
	await expect(ana.getByRole('navigation', { name: 'Role' }).getByRole('link', { name: 'Created by me', exact: true })).toHaveAttribute('aria-current', 'true');
	expect(await shown(ana, all)).toEqual([names.anaOpen, names.anaClosed]);

	await ana.goForward();
	await expect(ana).toHaveURL(/\/\?role=joined$/);
	await expect(ana.getByRole('navigation', { name: 'Role' }).getByRole('link', { name: 'Joined', exact: true })).toHaveAttribute('aria-current', 'true');
	expect(await shown(ana, all)).toEqual([names.benSecret]);

	expect(dataRequests).toEqual([]);

	// Switching tabs loads the target scope from the server and updates counts and featured Pool.
	await pick(ana, 'Pool tabs', 'Explore');
	await expect(ana).toHaveURL(/\/\?tab=explore$/);
	await expect(ana.getByRole('heading', { name: names.benListed, level: 2 })).toBeVisible();
	expect(dataRequests.some((url) => url.includes('__data.json'))).toBe(true);
	await expect(statusNav.getByRole('link', { name: 'Open', exact: true })).toContainText(/\d+/);
	await expect(ana.getByRole('region', { name: 'Hero' }).getByRole('link', { name: /^Featured pool:/ })).toBeVisible();
	expect(await shown(ana, all)).toEqual([names.anaOpen, names.benListed]);

	ana.off('request', onRequest);

	// Deep link restores the exact selection on a fresh load.
	await open(ana, '/?status=closed&role=created');
	await expect(ana.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: 'Closed', exact: true })).toHaveAttribute('aria-current', 'true');
	await expect(ana.getByRole('navigation', { name: 'Role' }).getByRole('link', { name: 'Created by me', exact: true })).toHaveAttribute('aria-current', 'true');
	expect(await shown(ana, all)).toEqual([names.anaClosed]);
});

test('both lists default to Pools accepting Picks before newer closed Pools', { annotation: { type: 'no-ac', description: 'checks the default sort, which no story has an AC for' } }, async ({ page }) => {
	await logInAsNewUser(page);
	const accepting = unique('Zebra picks');
	const closed = unique('Alpine closed');
	await createPool(page, accepting, '');
	await closePool(await createPool(page, closed, ''));

	for (const path of ['/', '/?tab=explore']) {
		await open(page, path);
		const headings = page.getByRole('region', { name: 'Pools list' }).getByRole('heading', {
			name: new RegExp(`^(${accepting}|${closed})$`),
			level: 2
		});
		const sort = page.getByRole('combobox', { name: 'Sort pools' });
		await expect(headings).toHaveText([accepting, closed]);
		await expect(sort).toHaveValue('default');
		await sort.selectOption('name-asc');
		await expect(headings).toHaveText([accepting, closed].sort());
	}
});
