import { expect, test } from './ac-tags.ts';
import type { Page } from '@playwright/test';
import { logIn, waitForHydration } from './account.ts';
import { betCard } from './pool.ts';
import { betRowCounts, resolve, seedBet, seedPick, seedPool, seedUser } from './seed.ts';

// US51: Delete a Bet.
const statement = 'Who wins?';
const confirmLabel = 'Confirm bet deletion';

async function setupBet({ closed = false } = {}) {
	const creator = await seedUser();
	const member = await seedUser();
	const poolId = await seedPool(creator.id, { deadlineInMs: closed ? -60_000 : 3_600_000 });
	const bet = await seedBet(poolId, ['Home', 'Away']);
	await seedPick(bet, member.id, 'Home');
	return { creator, member, bet, path: `/pools/${poolId}` };
}

async function openAs(page: Page, path: string, email: string) {
	await page.goto('/login');
	await logIn(page, email);
	await page.waitForURL('/');
	await page.goto(path);
	await waitForHydration(page);
}

async function postDeleteAction(page: Page, betId: string) {
	return page.evaluate(async (id) => {
		const body = new FormData();
		body.set('bet_id', id);
		const response = await fetch('?/deleteBet', {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		});
		return (await response.json()) as { type: string; status?: number; data?: string };
	}, betId);
}

for (const closed of [false, true]) {
	const state = closed ? 'closed' : 'open';

	test(`51.1 the confirm step shows the Pick count while the Pool is ${state}`, { tag: '@ac:51.1' }, async ({ page }) => {
		const { creator, path } = await setupBet({ closed });
		await openAs(page, path, creator.email);
		const card = betCard(page, statement);
		await card.getByRole('button', { name: 'Delete bet' }).click();
		await expect(card.getByRole('form', { name: confirmLabel })).toContainText('This will delete the bet and 1 pick.');
	});

	test(`51.2 confirming removes the Bet, Outcomes and Picks while the Pool is ${state}`, { tag: '@ac:51.2' }, async ({ page }) => {
		const { creator, bet, path } = await setupBet({ closed });
		await openAs(page, path, creator.email);
		const card = betCard(page, statement);
		await card.getByRole('button', { name: 'Delete bet' }).click();
		await card.getByRole('button', { name: 'Confirm deletion' }).click();
		await expect(page.getByRole('status').filter({ hasText: 'Bet deleted.' })).toBeVisible();
		await expect(card).toHaveCount(0);

		expect(await betRowCounts(bet.id)).toEqual({ bets: 0, outcomes: 0, picks: 0 });
	});
}

test('51.3 cancelling leaves the Bet and its Picks in place', { tag: '@ac:51.3' }, async ({ page }) => {
	const { creator, path } = await setupBet();
	await openAs(page, path, creator.email);
	const card = betCard(page, statement);
	await card.getByRole('button', { name: 'Delete bet' }).click();
	await card.getByRole('button', { name: 'Cancel' }).click();
	await expect(card.getByRole('form', { name: confirmLabel })).toHaveCount(0);
	await page.reload();
	await waitForHydration(page);
	await card.getByRole('button', { name: 'Delete bet' }).click();
	await expect(card.getByRole('form', { name: confirmLabel })).toContainText('This will delete the bet and 1 pick.');
});

test('51.4 a resolved Bet has no Delete button and the API returns 409', { tag: '@ac:51.4' }, async ({ page }) => {
	const { creator, bet, path } = await setupBet({ closed: true });
	await resolve(bet, 'Home');
	await openAs(page, path, creator.email);
	const card = betCard(page, statement);
	await expect(card).toBeVisible();
	await expect(card.getByRole('button', { name: 'Delete bet' })).toHaveCount(0);
	const result = await postDeleteAction(page, bet.id);
	expect(result).toMatchObject({ type: 'failure', status: 409 });
	expect(result.data).toContain('This bet is already resolved.');
});

test('51.5 the API returns 403 when a non-Creator tries to delete a Bet', { tag: '@ac:51.5' }, async ({ page }) => {
	const { member, bet, path } = await setupBet();
	await openAs(page, path, member.email);
	const card = betCard(page, statement);
	await expect(card).toBeVisible();
	await expect(card.getByRole('button', { name: 'Delete bet' })).toHaveCount(0);
	const result = await postDeleteAction(page, bet.id);
	expect(result).toMatchObject({ type: 'failure', status: 403 });
	expect(result.data).toContain("Only the pool's creator can delete its bets.");
});
