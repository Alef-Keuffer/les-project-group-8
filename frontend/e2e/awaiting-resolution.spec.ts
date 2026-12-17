import { expect, test } from './ac-tags.ts';
import type { Browser, Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import { addBet, betCard, closePool, createPool, GOALS, join, resolve, WINNER, backToPool, openManagePool } from './pool.ts';
import { logInAsNewUser } from './seed.ts';

// US54: Bets awaiting Resolution and Resolved Pools.

const unique = (prefix: string) => `${prefix} ${crypto.randomUUID().slice(0, 8)}`;

async function person(browser: Browser): Promise<Page> {
	const page = await (await browser.newContext()).newPage();
	await logInAsNewUser(page);
	return page;
}

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

const poolCard = (page: Page, name: string) =>
	page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true, level: 2 }) });

test('54.1 a closed, unresolved Bet shows Awaiting resolution and Manage pool shows the count to the Creator only', { tag: '@ac:54.1' }, async ({
	page,
	browser
}) => {
	await logInAsNewUser(page);
	const path = await createPool(page, unique('Awaiting'), '', { listed: true });
	await addBet(page, WINNER);
	await addBet(page, GOALS);

	const member = await person(browser);
	await join(member, path);

	// Before the deadline, neither Bet awaits resolution.
	await expect(page.getByText('Awaiting resolution')).toHaveCount(0);
	await expect((await openManagePool(page)).getByText(/await.*resolution/i)).toHaveCount(0);

	await closePool(path);
	await open(page, path);

	await expect(betCard(page, WINNER.statement).getByText('Awaiting resolution', { exact: true })).toBeVisible();
	await expect(betCard(page, GOALS.statement).getByText('Awaiting resolution', { exact: true })).toBeVisible();
	await expect((await openManagePool(page)).getByText('2 bets await resolution', { exact: true })).toBeVisible();

	// A Member does not see the Creator's awaiting cue or Manage pool.
	await open(member, path);
	await expect(member.getByText('Awaiting resolution')).toHaveCount(0);
	await expect(member.getByRole('link', { name: 'Manage pool' })).toHaveCount(0);

	// Resolving one Bet drops the count to 1 and removes the cue from that Bet only.
	await backToPool(page, path);
	await resolve(page, WINNER.statement, 'Home');
	await expect(betCard(page, WINNER.statement).getByText('Awaiting resolution')).toHaveCount(0);
	await expect(betCard(page, GOALS.statement).getByText('Awaiting resolution', { exact: true })).toBeVisible();
	await expect((await openManagePool(page)).getByText('1 bet awaits resolution', { exact: true })).toBeVisible();
});

test('54.2 home’s Pool card shows Needs resolution for the Creator only while any Bet is closed and unresolved', { tag: '@ac:54.2' }, async ({
	page,
	browser
}) => {
	await logInAsNewUser(page);
	const name = unique('Needs res');
	const path = await createPool(page, name, '', { listed: true });
	await addBet(page, WINNER);

	const member = await person(browser);
	await join(member, path);
	const visitor = await (await browser.newContext()).newPage();

	await closePool(path);

	await open(page, '/');
	await expect(poolCard(page, name).getByText('Needs resolution', { exact: true })).toBeVisible();

	await open(member, '/');
	await expect(poolCard(member, name)).toBeVisible();
	await expect(poolCard(member, name).getByText('Needs resolution')).toHaveCount(0);

	await open(visitor, '/');
	await expect(poolCard(visitor, name)).toBeVisible();
	await expect(poolCard(visitor, name).getByText('Needs resolution')).toHaveCount(0);

	// Once resolved, Needs resolution disappears for the Creator too.
	await open(page, path);
	await resolve(page, WINNER.statement, 'Home');
	await open(page, '/');
	await expect(poolCard(page, name).getByText('Needs resolution')).toHaveCount(0);
	await expect(poolCard(page, name).getByText('Resolved', { exact: true })).toBeVisible();
});

test('54.3 a Closed Pool with at least one Bet, all resolved, shows the Resolved badge to everyone', { tag: '@ac:54.3' }, async ({
	page,
	browser
}) => {
	await logInAsNewUser(page);
	const name = unique('All resolved');
	const path = await createPool(page, name, '', { listed: true });
	await addBet(page, WINNER);

	const visitor = await (await browser.newContext()).newPage();
	await closePool(path);
	await open(page, path);
	await expect(page.getByText('Closed', { exact: true })).toBeVisible();

	await resolve(page, WINNER.statement, 'Home');
	await expect(page.getByText('Resolved', { exact: true })).toBeVisible();
	await expect((await openManagePool(page)).getByText(/await.*resolution/i)).toHaveCount(0);

	await open(visitor, path);
	await expect(visitor.getByText('Resolved', { exact: true })).toBeVisible();

	await open(visitor, '/');
	await expect(poolCard(visitor, name).getByText('Resolved', { exact: true })).toBeVisible();
});

test('54.4 a Closed Pool with no Bets stays Closed', { tag: '@ac:54.4' }, async ({ page, browser }) => {
	await logInAsNewUser(page);
	const name = unique('No bets');
	const path = await createPool(page, name, '', { listed: true });
	const visitor = await (await browser.newContext()).newPage();

	await closePool(path);

	await open(page, path);
	await expect(page.getByText('Closed', { exact: true })).toBeVisible();
	await expect(page.getByText('Resolved', { exact: true })).toHaveCount(0);

	await open(visitor, path);
	await expect(visitor.getByText('Closed', { exact: true })).toBeVisible();
	await expect(visitor.getByText('Resolved', { exact: true })).toHaveCount(0);

	await open(visitor, '/');
	await expect(poolCard(visitor, name).getByText('Closed', { exact: true })).toBeVisible();
});

test('54.5 home’s Closed status filter includes Resolved Pools, with no Resolved option', { tag: '@ac:54.5' }, async ({ page }) => {
	await logInAsNewUser(page);
	const openName = unique('Still open');
	const closedName = unique('Still closed');
	const resolvedName = unique('Already resolved');

	await createPool(page, openName, '', { listed: true });

	const closedPath = await createPool(page, closedName, '', { listed: true });
	await addBet(page, WINNER);
	await closePool(closedPath);

	const resolvedPath = await createPool(page, resolvedName, '', { listed: true });
	await addBet(page, WINNER);
	await closePool(resolvedPath);
	await open(page, resolvedPath);
	await resolve(page, WINNER.statement, 'Home');

	await open(page, '/');
	const statusNav = page.getByRole('navigation', { name: 'Status' });
	await expect(statusNav.getByRole('link', { name: 'Resolved', exact: true })).toHaveCount(0);

	const closedLink = statusNav.getByRole('link', { name: 'Closed', exact: true });
	await closedLink.click();
	await expect(closedLink).toHaveAttribute('aria-current', 'true');

	await expect(poolCard(page, resolvedName)).toBeVisible();
	await expect(poolCard(page, resolvedName).getByText('Resolved', { exact: true })).toBeVisible();
	await expect(poolCard(page, closedName)).toBeVisible();
	await expect(poolCard(page, closedName).getByText('Closed', { exact: true })).toBeVisible();
	await expect(poolCard(page, openName)).toHaveCount(0);
});
