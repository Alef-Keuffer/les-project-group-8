import { expect, test } from './ac-tags.ts';
import type { Page } from '@playwright/test';
import { logIn, waitForHydration } from './account.ts';
import { betCard, closePool, pickOutcome, resolve, setPoolLockAt, WINNER } from './pool.ts';
import { seedBet, seedMember, seedPick, seedPool, seedUser } from './seed.ts';

// US56: Withdraw a Pick.
const DAY_MS = 86_400_000;

async function openAs(page: Page, email: string, path: string): Promise<void> {
	await page.goto('/login');
	await logIn(page, email);
	await page.waitForURL('/');
	await page.goto(path);
	await waitForHydration(page);
}

test('56.1 a Member can withdraw a Pick on an open Bet and pick again', { tag: '@ac:56.1' }, async ({ page }) => {
	const [creator, member] = await Promise.all([seedUser(), seedUser()]);
	const poolId = await seedPool(creator.id, { deadlineInMs: DAY_MS });
	await seedBet(poolId, WINNER.options, WINNER.statement);
	await seedMember(poolId, member.id);

	await openAs(page, member.email, `/pools/${poolId}`);
	const card = betCard(page, WINNER.statement);
	const withdraw = card.getByRole('button', { name: 'Withdraw', exact: true });
	await expect(withdraw).toHaveCount(0);
	await pickOutcome(page, WINNER.statement, 'Home');
	await withdraw.click();

	await expect(card.getByRole('status')).toHaveText('Pick withdrawn.');
	await expect(card.getByText('Saved: Home')).toHaveCount(0);
	await expect(withdraw).toHaveCount(0);
	await page.reload();
	await waitForHydration(page);
	await expect(card.getByRole('radio', { name: 'Home' })).not.toBeChecked();
	await expect(card.getByText('Saved: Home')).toHaveCount(0);

	await pickOutcome(page, WINNER.statement, 'Away');
});

test('56.2 past the Bet lock, Withdraw disappears and the API refuses to remove the Pick', { tag: '@ac:56.2' }, async ({ page }) => {
	const [creator, member] = await Promise.all([seedUser(), seedUser()]);
	const poolId = await seedPool(creator.id, { deadlineInMs: DAY_MS });
	const bet = await seedBet(poolId, WINNER.options, WINNER.statement);
	await seedPick(bet, member.id, 'Home');

	const path = `/pools/${poolId}`;
	await openAs(page, member.email, path);
	const card = betCard(page, WINNER.statement);
	const withdraw = card.getByRole('button', { name: 'Withdraw', exact: true });
	await expect(withdraw).toBeVisible();

	await setPoolLockAt(path);
	await page.reload();
	await waitForHydration(page);
	await expect(card.getByText('Picks are locked.', { exact: true })).toBeVisible();
	await expect(withdraw).toHaveCount(0);

	// The Member posts the withdraw action anyway, as a crafted request would.
	const result = await page.evaluate((id) => {
		const body = new FormData();
		body.set('bet_id', id);
		return fetch('?/withdrawPick', { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } })
			.then((res) => res.json())
			.then((data: { type: string; status?: number }) => [data.type, data.status]);
	}, bet.id);
	expect(result).toEqual(['failure', 409]);

	await page.reload();
	await expect(card.getByText('Your pick: Home', { exact: true })).toBeVisible();
});

test('56.3 a withdrawn Pick counts in no Record or Leaderboard when the Bet is resolved', { tag: '@ac:56.3' }, async ({ page, browser }) => {
	const [creator, member] = await Promise.all([seedUser(), seedUser()]);
	const poolId = await seedPool(creator.id, { deadlineInMs: DAY_MS });
	const bet = await seedBet(poolId, WINNER.options, WINNER.statement);
	await Promise.all([seedPick(bet, creator.id, 'Home'), seedPick(bet, member.id, 'Home')]);

	const path = `/pools/${poolId}`;
	await openAs(page, member.email, path);
	const card = betCard(page, WINNER.statement);
	await expect(card.getByText('Saved: Home')).toBeVisible();
	await card.getByRole('button', { name: 'Withdraw', exact: true }).click();
	await expect(card.getByRole('status')).toHaveText('Pick withdrawn.');

	await closePool(path);
	const creatorPage = await browser.newPage();
	try {
		await openAs(creatorPage, creator.email, path);
		await resolve(creatorPage, WINNER.statement, 'Home');
	} finally {
		await creatorPage.close();
	}

	await page.reload();
	const leaderboard = page.getByRole('region', { name: 'Leaderboard' });
	await expect(leaderboard.getByRole('rowheader')).toHaveText([creator.name]);
	const retainedRow = leaderboard.getByRole('row').filter({ has: page.getByRole('rowheader', { name: creator.name }) });
	await expect(retainedRow.getByRole('cell')).toHaveText(['1', '1', '0']);

	await leaderboard.getByRole('link', { name: creator.name, exact: true }).click();
	await expect(page.getByRole('definition')).toHaveText(['1 of 1', '100%', '1', '0']);

	await page.getByRole('banner').getByRole('link', { name: member.name, exact: true }).click();
	await expect(page.getByRole('heading', { name: member.name, level: 1 })).toBeVisible();
	await expect(page.getByRole('status')).toContainText('You have no Pools to show yet.');
	await expect(page.getByRole('definition')).toHaveCount(0);
});
