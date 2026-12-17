import { expect, test } from './ac-tags.ts';
import type { Browser, Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import { createPool } from './pool.ts';
import { logInAsNewUser } from './seed.ts';

// US40: Search Pools by name, with an optional regex mode. Every test shares one database, so each
// searches inside its own My Pools tab, where only its own Pools can appear.

async function person(browser: Browser): Promise<Page> {
	const page = await (await browser.newContext()).newPage();
	await logInAsNewUser(page);
	return page;
}

const suffix = () => crypto.randomUUID().slice(0, 8);

async function open(page: Page, path = '/'): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

function searchBox(page: Page) {
	return page.getByRole('searchbox', { name: 'Search pools by name' });
}

async function search(page: Page, text: string): Promise<void> {
	await searchBox(page).fill(text);
	await page.waitForURL((url) => url.searchParams.get('name') === text);
}

async function searchRegex(page: Page, pattern: string): Promise<void> {
	await searchBox(page).fill(`/${pattern}/`);
	await page.waitForURL(
		(url) => url.searchParams.get('name') === pattern && url.searchParams.get('regex') === 'true'
	);
}

async function pick(page: Page, group: string, choice: string): Promise<void> {
	const link = page.getByRole('navigation', { name: group }).getByRole('link', { name: choice, exact: true });
	await link.click();
	await expect(link).toHaveAttribute('aria-current', /^(page|true)$/);
}

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true, level: 2 });

test('40.1 a name search shows matching Pools with the tab and filters I have on', { tag: '@ac:40.1' }, async ({ browser }) => {
	const page = await person(browser);
	const id = suffix();
	const worldCup = `World Cup ${id}`;
	const euro = `Euro ${id}`;
	await createPool(page, worldCup, '', { listed: true });
	await createPool(page, euro, '', { listed: true });

	await open(page);
	await search(page, 'cup');

	await expect(heading(page, worldCup)).toBeVisible();
	await expect(heading(page, euro)).toHaveCount(0);

	await pick(page, 'Role', 'Created by me');
	await expect(heading(page, worldCup)).toBeVisible();
	await expect(heading(page, euro)).toHaveCount(0);

	await pick(page, 'Status', 'Open');
	await expect(heading(page, worldCup)).toBeVisible();
	await expect(heading(page, euro)).toHaveCount(0);
});

test('40.2 regex mode off takes special characters literally', { tag: '@ac:40.2' }, async ({ browser }) => {
	const page = await person(browser);
	const id = suffix();
	const literal = `Literal a.b ${id}`;
	const other = `Literal axb ${id}`;
	await createPool(page, literal, '', { listed: true });
	await createPool(page, other, '', { listed: true });

	await open(page);
	await search(page, 'a.b');

	await expect(heading(page, literal)).toBeVisible();
	await expect(heading(page, other)).toHaveCount(0);
});

test('40.3 regex mode on matches a case-insensitive POSIX regex and survives a reload', { tag: '@ac:40.3' }, async ({ browser }) => {
	const page = await person(browser);
	const worldCup = `World Cup ${suffix()}`;
	await createPool(page, worldCup, '', { listed: true });

	await open(page);
	await searchRegex(page, '^world');

	await expect(heading(page, worldCup)).toBeVisible();

	await page.reload();
	await waitForHydration(page);
	await expect(searchBox(page)).toHaveValue('/^world/');
	await expect(heading(page, worldCup)).toBeVisible();
});

test('40.4 an invalid regex shows "Invalid search pattern" under the box', { tag: '@ac:40.4' }, async ({ browser }) => {
	const page = await person(browser);

	await open(page);
	await searchRegex(page, '(');

	await expect(page.getByRole('alert')).toHaveText('Invalid search pattern');
});

test('40.5 a search longer than 100 characters is refused with a message', { tag: '@ac:40.5' }, async ({ browser }) => {
	const page = await person(browser);

	await open(page);
	await search(page, 'x'.repeat(101));

	await expect(page.getByRole('alert')).toHaveText('Search must be at most 100 characters.');
});

test('40.6 an unlisted Pool I am not a Member of is never in the results', { tag: '@ac:40.6' }, async ({ browser }) => {
	const secret = `Secret ${suffix()}`;
	const ben = await person(browser);
	await createPool(ben, secret, '', { listed: false });

	const ana = await person(browser);
	await open(ana, '/?tab=explore');
	await search(ana, secret);

	await expect(heading(ana, secret)).toHaveCount(0);
});
