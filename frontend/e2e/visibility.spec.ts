import { expect, test } from './ac-tags.ts';
import type { Browser, Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import { addBet, betCard, closePool, createPool, join, pickOutcome, WINNER } from './pool.ts';
import { logInAsNewUser } from './seed.ts';

// US37: Unlisted Pools (ADR 0011). 37.3 is an API rule (404 on an unlisted Pool's Leaderboard and
// Picks), checked in backend/tests/acceptance/test_us37_unlisted_pools.py.

const UNLISTED_NOTE = 'This pool is unlisted. Only its members can see its bets and leaderboard.';
const membership = (page: Page) => page.getByRole('region', { name: 'Membership' });

async function person(browser: Browser): Promise<{ page: Page; name: string; email: string }> {
	const page = await (await browser.newContext()).newPage();
	return { page, ...(await logInAsNewUser(page)) };
}

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

const uniqueName = (prefix: string) => `${prefix} ${crypto.randomUUID().slice(0, 8)}`;

/** Ana's unlisted Pool with one radio Bet. */
async function unlistedPool(browser: Browser) {
	const ana = await person(browser);
	const name = uniqueName('Secret derby');
	const path = await createPool(ana.page, name, 'Only for friends.', { listed: false });
	await addBet(ana.page, WINNER);
	return { ana, name, path };
}

test('37.1, 37.7 a new Pool is unlisted unless ticked, and only listed Pools are on the list', { tag: ['@ac:37.1', '@ac:37.7'] }, async ({ page }) => {
	await logInAsNewUser(page);
	const hidden = uniqueName('Quiet pool');
	await page.goto('/pools/new');
	await waitForHydration(page);
	await expect(page.getByLabel('Listed')).not.toBeChecked();
	await createPool(page, hidden, '', { listed: false });
	const shown = uniqueName('Open pool');
	await createPool(page, shown, '', { listed: true });

	await open(page, '/?tab=explore');
	await expect(page.getByRole('link', { name: shown, exact: true })).toBeVisible();
	await expect(page.getByRole('link', { name: hidden, exact: true })).toHaveCount(0);
});

test('7.1 offers a clean invitation link after creating an unlisted Pool', { tag: '@ac:7.1' }, async ({ browser, page }) => {
	await logInAsNewUser(page);
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	const path = await createPool(page, uniqueName('Friends pool'), '', { listed: false });
	const invite = page.getByRole('region', { name: 'Pool created' });
	await expect(invite).toContainText('Share the link with friends');

	await invite.getByRole('button', { name: 'Copy invite link' }).click();
	await expect(invite.getByText('Link copied.')).toBeVisible();
	const copied = await page.evaluate(() => navigator.clipboard.readText());
	expect(copied).toBe(new URL(path, page.url()).href);

	const guest = await browser.newPage();
	await open(guest, copied);
	await expect(guest.getByText(UNLISTED_NOTE)).toBeVisible();
	await expect(membership(guest).getByRole('link', { name: 'Request to join' })).toBeVisible();
	await expect(guest.getByRole('button', { name: 'Copy invite link' })).toHaveCount(0);
	await guest.close();

	await createPool(page, uniqueName('Listed pool'), '', { listed: true });
	await expect(page.getByRole('button', { name: 'Copy invite link' })).toHaveCount(0);
});

test('37.2 a non-Member, logged out included, sees only the join page', { tag: '@ac:37.2' }, async ({ browser, page }) => {
	const { name, path } = await unlistedPool(browser);
	const ben = await person(browser);

	for (const viewer of [ben.page, page]) {
		await open(viewer, path);
		await expect(viewer.getByRole('heading', { name, level: 1 })).toBeVisible();
		await expect(viewer.getByText('Only for friends.')).toBeVisible();
		await expect(viewer.getByText(UNLISTED_NOTE)).toBeVisible();
		await expect(viewer.getByRole('heading', { name: 'Bets' })).toHaveCount(0);
	}
	await expect(membership(ben.page).getByRole('button', { name: 'Request to join' })).toBeVisible();
	await expect(membership(page).getByRole('link', { name: 'Request to join' })).toBeVisible();
});

test('37.4, 37.5 a former Member sees the join page, their Pick still counts, and their Record leaves the Pool out', { tag: ['@ac:37.4', '@ac:37.5'] }, async ({
	browser
}) => {
	const { ana, path } = await unlistedPool(browser);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Away');
	await membership(ben.page).getByRole('button', { name: 'Leave pool' }).click();
	await expect(ben.page.getByText(UNLISTED_NOTE)).toBeVisible();

	await closePool(path);
	await open(ana.page, path);
	const benOnBoard = ana.page.getByRole('region', { name: 'Leaderboard' }).getByRole('link', { name: ben.name, exact: true });
	await expect(benOnBoard).toBeVisible();
	const record = (await benOnBoard.getAttribute('href'))!;

	// His own Record leaves the Pool out, and asking for it by hand is refused (ADR 0008).
	await open(ben.page, record);
	await expect(ben.page.getByRole('status')).toContainText('You have no Pools to show yet.');
	await open(ben.page, `${record}?pool=${path.split('/').pop()}`);
	await expect(ben.page.getByRole('alert')).toHaveText('Pool not found.');
});

test('37.6 anyone reads a listed Pool, logged out included', { tag: '@ac:37.6' }, async ({ browser, page }) => {
	const ana = await person(browser);
	const path = await createPool(ana.page, uniqueName('Open derby'), '', { listed: true });
	await addBet(ana.page, WINNER);

	await open(page, path);
	await expect(betCard(page, WINNER.statement)).toBeVisible();
	await expect(page.getByText(UNLISTED_NOTE)).toHaveCount(0);
});
