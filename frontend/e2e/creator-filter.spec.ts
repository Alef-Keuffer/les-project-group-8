import { expect, test, type Page } from '@playwright/test';
import { signUp, waitForHydration } from './account.ts';
import { seedPool, seedUser } from './seed.ts';

// US41: Filter Pools by Creator. Every test shares one database, so each uses a unique suffix.

const suffix = () => crypto.randomUUID().slice(0, 8);
const DAY_MS = 86_400_000;

function typeahead(page: Page) {
	return page.getByRole('combobox', { name: 'Created by' });
}

function filterUsers(page: Page) {
	return page.getByRole('searchbox', { name: 'Filter Users' });
}

function suggestions(page: Page) {
	return page.getByRole('dialog', { name: 'Created by options' }).getByRole('checkbox');
}

async function openTypeahead(page: Page) {
	await typeahead(page).click();
	await expect(page.getByRole('dialog', { name: 'Created by options' })).toBeVisible();
	return filterUsers(page);
}

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true, level: 2 });

async function open(page: Page, path = '/'): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

/** The shortest id prefix of at least 4 characters that tells same-name Users apart. */
function shortestTag(id: string, otherIds: string[]): string {
	const target = id.toLowerCase();
	const others = otherIds.map((other) => other.toLowerCase());
	for (let length = 4; length <= target.length; length += 1) {
		const prefix = target.slice(0, length);
		if (!others.some((other) => other.slice(0, length) === prefix)) return prefix;
	}
	return target;
}

test('41.1 2+ characters in Created by offer at most 10 matching Users, case-insensitively, logged in or not', async ({
	browser,
	page
}) => {
	const tag = suffix();
	const names = Array.from({ length: 12 }, (_, index) => `Creator ${tag} ${index}`);
	await Promise.all(names.map((name) => seedUser(name)));

	await open(page);
	const filter = await openTypeahead(page);
	await filter.fill(`creator ${tag}`);
	await expect(suggestions(page)).toHaveCount(10);

	const context = await browser.newContext();
	const loggedIn = await context.newPage();
	await signUp(loggedIn);
	await open(loggedIn);
	const loggedInFilter = await openTypeahead(loggedIn);
	await loggedInFilter.fill(`CREATOR ${tag}`);
	await expect(suggestions(loggedIn)).toHaveCount(10);
	await context.close();
});

test('41.2 1 character runs no User search', async ({ page }) => {
	const tag = suffix();
	await seedUser(`OneChar ${tag}`);
	await open(page);

	const requests: string[] = [];
	page.on('request', (request) => {
		if (new URL(request.url()).pathname === '/users') requests.push(request.url());
	});
	const filter = await openTypeahead(page);
	await filter.fill('O');
	await page.waitForTimeout(300);

	expect(requests).toEqual([]);
	await expect(suggestions(page)).toHaveCount(0);
	await expect(page.getByText('Type at least 2 characters to find Users.')).toBeVisible();
});

test('41.3 Users sharing a name get their shortest distinguishing tag of at least 4 characters; unique names get none', async ({
	page
}) => {
	const tag = suffix();
	const sharedName = `alef ${tag}`;
	const uniqueName = `other ${tag}`;
	const [first, second] = await Promise.all([seedUser(sharedName), seedUser(sharedName)]);
	await seedUser(uniqueName);
	await open(page);
	const filter = await openTypeahead(page);

	await filter.fill(tag);

	await expect(suggestions(page)).toHaveCount(3);
	const firstTag = shortestTag(first.id, [second.id]);
	const secondTag = shortestTag(second.id, [first.id]);
	await expect(page.getByRole('checkbox', { name: `${sharedName} #${firstTag}`, exact: true })).toBeVisible();
	await expect(page.getByRole('checkbox', { name: `${sharedName} #${secondTag}`, exact: true })).toBeVisible();
	await expect(page.getByRole('checkbox', { name: uniqueName, exact: true })).toBeVisible();
});

test('41.4 picking a User reloads only the Pools that User created, combined with the other controls', async ({
	page
}) => {
	const tag = suffix();
	const anaName = `Ana ${tag}`;
	const benName = `Ben ${tag}`;
	const [ana, ben] = await Promise.all([seedUser(anaName), seedUser(benName)]);
	const anaOpen = `Ana open ${tag}`;
	const anaClosed = `Ana closed ${tag}`;
	const benOpen = `Ben open ${tag}`;
	await Promise.all([
		seedPool(ana.id, { name: anaOpen, listed: true, deadlineInMs: DAY_MS }),
		seedPool(ana.id, { name: anaClosed, listed: true, deadlineInMs: -DAY_MS }),
		seedPool(ben.id, { name: benOpen, listed: true, deadlineInMs: DAY_MS })
	]);
	await open(page);
	const filter = await openTypeahead(page);

	await filter.fill(`Ana ${tag}`);
	await page.getByRole('checkbox', { name: anaName, exact: true }).click();
	await page.waitForURL((url) => url.searchParams.get('creator') === ana.id);

	await expect(heading(page, anaOpen)).toBeVisible();
	await expect(heading(page, anaClosed)).toBeVisible();
	await expect(heading(page, benOpen)).toHaveCount(0);
	await expect(typeahead(page)).toHaveText(anaName);

	await page.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: 'Closed', exact: true }).click();
	await expect(heading(page, anaClosed)).toBeVisible();
	await expect(heading(page, anaOpen)).toHaveCount(0);

	await page.reload();
	await waitForHydration(page);
	await expect(heading(page, anaClosed)).toBeVisible();
	await expect(heading(page, anaOpen)).toHaveCount(0);
	await expect(heading(page, benOpen)).toHaveCount(0);
	await expect(typeahead(page)).toHaveText(anaName);

	await page.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: 'All', exact: true }).click();
	await expect(heading(page, anaOpen)).toBeVisible();
	await page.getByRole('button', { name: 'Clear Created by filter' }).click();
	await expect(page).not.toHaveURL(/creator=/);
	await expect(heading(page, benOpen)).toBeVisible();
});

test('41.5 using the filter never loads the full list of Users', async ({ page }) => {
	const tag = suffix();
	await Promise.all(Array.from({ length: 11 }, (_, index) => seedUser(`Many ${tag} ${index}`)));
	await open(page);

	const searches: string[] = [];
	const responseCounts: number[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (url.pathname === '/users') searches.push(url.searchParams.get('name') ?? '');
	});
	page.on('response', (response) => {
		const url = new URL(response.url());
		if (url.pathname !== '/users' || !response.ok()) return;
		void response
			.json()
			.then((body: unknown) => {
				if (Array.isArray(body)) responseCounts.push(body.length);
			})
			.catch(() => {});
	});

	const filter = await openTypeahead(page);
	await filter.fill('M');
	await page.waitForTimeout(300);
	expect(searches).toEqual([]);

	await filter.fill(`many ${tag}`);
	await expect(suggestions(page)).toHaveCount(10);
	await expect.poll(() => searches.length).toBeGreaterThan(0);
	await expect.poll(() => responseCounts.length).toBeGreaterThan(0);
	expect(searches.every((name) => name.length >= 2)).toBe(true);
	expect(searches.at(-1)).toBe(`many ${tag}`);
	expect(responseCounts.every((count) => count <= 10)).toBe(true);
});
