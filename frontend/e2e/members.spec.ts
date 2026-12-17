import { expect, test } from './ac-tags.ts';
import type { Browser, Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import { addBet, betCard, closePool, createPool, join, pickOutcome, resolve, WINNER } from './pool.ts';
import { logInAsNewUser } from './seed.ts';

// US38: Manage Members (ADR 0008).

async function person(browser: Browser): Promise<{ page: Page; name: string; email: string }> {
	const page = await (await browser.newContext()).newPage();
	return { page, ...(await logInAsNewUser(page)) };
}

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

/** The Members page, through the people icon. */
async function manage(page: Page, path: string): Promise<void> {
	await open(page, path);
	await page.getByRole('link', { name: /^Members/ }).click();
	await page.waitForURL(`${path}/members`);
}

async function remove(page: Page, name: string, picks: 'Keep their picks' | 'Delete their picks'): Promise<void> {
	await page.getByRole('button', { name: `Remove ${name}` }).click();
	const confirm = page.getByRole('form', { name: `Remove ${name}?` });
	await confirm.getByLabel(picks).check();
	await confirm.getByRole('button', { name: 'Confirm remove' }).click();
	await expect(confirm).toHaveCount(0);
	await expect(page.getByRole('region', { name: 'Current members' }).getByText(name)).toHaveCount(0);
}

const leaderboard = (page: Page) => page.getByRole('region', { name: 'Leaderboard' });

/** Ana's listed Pool with one radio Bet, and Ben, a Member who picked Away. */
async function anaAndBen(browser: Browser) {
	const ana = await person(browser);
	const path = await createPool(ana.page, `Derby ${crypto.randomUUID().slice(0, 8)}`, '', { listed: true });
	await addBet(ana.page, WINNER);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Away');
	return { ana, ben, path };
}

test('38.1 anyone who reads the Pool sees its Members, without the Creator\'s controls', { tag: '@ac:38.1' }, async ({ browser, page }) => {
	const { ana, ben, path } = await anaAndBen(browser);
	const clara = await person(browser);

	for (const viewer of [ben.page, clara.page, page]) {
		await manage(viewer, path);
		const members = viewer.getByRole('region', { name: 'Current members' });
		await expect(members.getByRole('listitem')).toHaveText([`${ana.name} (creator)`, ben.name]);
		await expect(members.getByRole('button')).toHaveCount(0);
		await expect(viewer.getByRole('region', { name: 'Join requests' })).toHaveCount(0);
		await expect(viewer.getByRole('region', { name: 'Former Members with Picks' })).toHaveCount(0);
	}
});

test('38.1 a non-Member opening an unlisted Pool’s Members page is sent back to its join page', { tag: '@ac:38.1' }, async ({
	browser,
	page
}) => {
	const ana = await person(browser);
	const unlistedPath = await createPool(ana.page, `Secret ${crypto.randomUUID().slice(0, 8)}`, '', { listed: false });
	const clara = await person(browser);

	for (const viewer of [clara.page, page]) {
		await open(viewer, `${unlistedPath}/members`);
		await expect(viewer).toHaveURL(unlistedPath);
		await expect(viewer.getByText('This pool is unlisted. Only its members can see its bets and leaderboard.')).toBeVisible();
		await expect(viewer.getByRole('region', { name: 'Current members' })).toHaveCount(0);
	}
});

test('38.2, 38.6 removing keeps the Picks by default, and the former Member is tagged', { tag: ['@ac:38.2', '@ac:38.6'] }, async ({ browser }) => {
	const { ana, ben, path } = await anaAndBen(browser);
	await manage(ana.page, path);
	await remove(ana.page, ben.name, 'Keep their picks');

	await open(ben.page, path);
	await expect(betCard(ben.page, WINNER.statement).getByRole('radio')).toHaveCount(0);

	await closePool(path);
	await open(ana.page, path);
	await expect(leaderboard(ana.page).getByRole('rowheader', { name: `${ben.name} former member` })).toBeVisible();
	await expect(betCard(ana.page, WINNER.statement).getByRole('listitem').filter({ hasText: ben.name })).toContainText(
		'former member'
	);
});

test('38.3 removing can delete the Picks', { tag: '@ac:38.3' }, async ({ browser }) => {
	const { ana, ben, path } = await anaAndBen(browser);
	await manage(ana.page, path);
	await remove(ana.page, ben.name, 'Delete their picks');

	await closePool(path);
	await open(ana.page, path);
	await expect(leaderboard(ana.page).getByText(ben.name)).toHaveCount(0);
});

test('38.4 the Creator cannot remove themselves', { tag: '@ac:38.4' }, async ({ browser }) => {
	const { ana, ben, path } = await anaAndBen(browser);
	await manage(ana.page, path);
	await expect(ana.page.getByRole('button', { name: `Remove ${ben.name}` })).toBeVisible();
	await expect(ana.page.getByRole('button', { name: `Remove ${ana.name}` })).toHaveCount(0);
});

test('38.5 the Creator deletes a former Member’s Picks after a Resolution', { tag: '@ac:38.5' }, async ({ browser }) => {
	const { ana, ben, path } = await anaAndBen(browser);
	await open(ben.page, path);
	await ben.page.getByRole('region', { name: 'Membership' }).getByRole('button', { name: 'Leave pool' }).click();
	await closePool(path);
	await open(ana.page, path);
	await resolve(ana.page, WINNER.statement, 'Away');

	await manage(ana.page, path);
	const former = ana.page.getByRole('region', { name: 'Former Members with Picks' });
	await expect(former.getByRole('listitem').filter({ hasText: ben.name })).toContainText('1 pick');
	await former.getByRole('button', { name: `Delete ${ben.name}'s picks` }).click();
	await former.getByRole('button', { name: 'Yes, delete' }).click();
	await expect(former.getByText('No former members have picks here.')).toBeVisible();

	await open(ana.page, path);
	await expect(leaderboard(ana.page).getByText(ben.name)).toHaveCount(0);
});

test('38.7 a removed User can ask to join again', { tag: '@ac:38.7' }, async ({ browser }) => {
	const { ana, ben, path } = await anaAndBen(browser);
	await manage(ana.page, path);
	await remove(ana.page, ben.name, 'Keep their picks');

	await open(ben.page, path);
	const membership = ben.page.getByRole('region', { name: 'Membership' });
	await membership.getByRole('button', { name: 'Request to join' }).click();
	await expect(membership.getByText('Your request to join is pending.')).toBeVisible();
});
