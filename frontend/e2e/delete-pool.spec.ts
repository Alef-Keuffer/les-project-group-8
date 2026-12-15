import { expect, test, type Page } from '@playwright/test';
import { logIn, waitForHydration } from './account.ts';
import { betCard } from './pool.ts';
import { poolRows, resolve, seedBet, seedPick, seedPool, seedUser } from './seed.ts';

// US52: Delete a Pool.
const winner = 'Who wins?';
const penalties = 'Will it go to penalties?';
const confirmLabel = 'Confirm pool deletion';

async function setupPool({ closed = false } = {}) {
	const creator = await seedUser();
	const member = await seedUser();
	const poolId = await seedPool(creator.id, { deadlineInMs: closed ? -60_000 : 3_600_000 });
	const winnerBet = await seedBet(poolId, ['Home', 'Away'], winner);
	const penaltiesBet = await seedBet(poolId, ['Yes', 'No'], penalties);
	await seedPick(winnerBet, member.id, 'Home');
	await seedPick(penaltiesBet, member.id, 'No');
	return {
		creator,
		member,
		poolId,
		winnerBet,
		betIds: [winnerBet.id, penaltiesBet.id],
		path: `/pools/${poolId}`
	};
}

async function openAs(page: Page, path: string, email: string) {
	await page.goto('/login');
	await logIn(page, email);
	await page.waitForURL('/');
	await page.goto(path);
	await waitForHydration(page);
}

async function postDeleteAction(page: Page) {
	return page.evaluate(async () => {
		const response = await fetch('?/deletePool', {
			method: 'POST',
			body: new FormData(),
			headers: { 'x-sveltekit-action': 'true' }
		});
		return (await response.json()) as { type: string; status?: number; data?: string };
	});
}

const managePool = (page: Page) => page.getByRole('region', { name: 'Manage pool' });

test('52.1 the Creator opens an inline confirmation for a Pool without resolved Bets', async ({ page }) => {
	// Given an open Pool with unresolved Bets, viewed by its Creator.
	const { creator, path } = await setupPool();
	await openAs(page, path, creator.email);
	const manage = managePool(page);
	const confirmation = manage.getByRole('form', { name: confirmLabel });
	await expect(confirmation).toHaveCount(0);

	// When the Creator chooses Delete pool.
	await manage.getByRole('button', { name: 'Delete pool', exact: true }).click();

	// Then the confirmation appears within Manage pool on the same page.
	await expect(page).toHaveURL(path);
	await expect(confirmation).toContainText('This will permanently delete the pool and all its bets, outcomes, and picks.');
	await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeVisible();
	await expect(confirmation.getByRole('button', { name: 'Confirm deletion' })).toBeVisible();
});

test('52.2 confirming returns home and hard-deletes a closed Pool, its Bets, Outcomes and Picks', async ({ page }) => {
	test.fixme(true, 'Blocked by #512: the repository needs an atomic Pool delete.');
	// Given a closed Pool with unresolved Bets and saved Picks.
	const { creator, poolId, betIds, path } = await setupPool({ closed: true });
	await openAs(page, path, creator.email);
	await expect(page.getByText('Closed', { exact: true })).toBeVisible();
	const before = await poolRows(poolId, betIds);
	expect(before.pools).toHaveLength(1);
	expect(before.bets).toHaveLength(2);
	expect(before.outcomes).toHaveLength(4);
	expect(before.picks).toHaveLength(2);

	// When the Creator opens and confirms the deletion.
	const manage = managePool(page);
	await manage.getByRole('button', { name: 'Delete pool', exact: true }).click();
	await manage.getByRole('form', { name: confirmLabel }).getByRole('button', { name: 'Confirm deletion' }).click();

	// Then home opens and every related row has been removed from the database.
	await expect(page).toHaveURL('/');
	await expect(page.getByText('No pools here yet.')).toBeVisible();
	expect(await poolRows(poolId, betIds)).toEqual({ pools: [], bets: [], outcomes: [], picks: [] });
});

test('eligible Pool deletion preserves rows until the atomic write is available (#512)', async ({ page }) => {
	const { creator, poolId, betIds, path } = await setupPool({ closed: true });
	await openAs(page, path, creator.email);
	const before = await poolRows(poolId, betIds);

	const manage = managePool(page);
	await manage.getByRole('button', { name: 'Delete pool', exact: true }).click();
	await manage.getByRole('form', { name: confirmLabel }).getByRole('button', { name: 'Confirm deletion' }).click();

	await expect(manage.getByRole('alert')).toHaveText('Pool deletion is temporarily unavailable.');
	await expect(page).toHaveURL(path);
	expect(await poolRows(poolId, betIds)).toEqual(before);
});

test('52.3 cancelling leaves the Pool, its Bets, Outcomes and Picks unchanged', async ({ page }) => {
	// Given the Creator opened the confirmation on an eligible Pool.
	const { creator, poolId, betIds, path } = await setupPool();
	await openAs(page, path, creator.email);
	const before = await poolRows(poolId, betIds);
	const manage = managePool(page);
	const deleteButton = manage.getByRole('button', { name: 'Delete pool', exact: true });
	await deleteButton.click();
	const confirmation = manage.getByRole('form', { name: confirmLabel });

	// When the Creator cancels.
	await confirmation.getByRole('button', { name: 'Cancel' }).click();

	// Then the Pool remains open on the same page and its data is unchanged.
	await expect(confirmation).toHaveCount(0);
	await expect(deleteButton).toBeVisible();
	await expect(page).toHaveURL(path);
	expect(await poolRows(poolId, betIds)).toEqual(before);
});

test('52.4 one resolved Bet hides Delete pool and the deletion action returns 409', async ({ page }) => {
	// Given a closed Pool with one resolved Bet and one unresolved Bet.
	const { creator, member, poolId, betIds, winnerBet, path } = await setupPool({ closed: true });
	await resolve(winnerBet, 'Home');
	await openAs(page, path, creator.email);
	await expect(betCard(page, winner).getByText(/winning outcome: Home/)).toBeVisible();
	await expect(betCard(page, penalties).getByRole('button', { name: 'Resolve bet' })).toBeVisible();
	const before = await poolRows(poolId, betIds);
	const memberScore = page.getByRole('region', { name: 'Leaderboard' }).getByRole('row').filter({ hasText: member.name });
	await expect(memberScore.getByRole('cell')).toHaveText(['1', '1', '0']);

	// When the Creator looks for the button and submits the deletion action anyway.
	const manage = managePool(page);
	await expect(manage).toBeVisible();
	await expect(manage.getByRole('button', { name: 'Delete pool', exact: true })).toHaveCount(0);
	const result = await postDeleteAction(page);

	// Then the action reports the API conflict and preserves the Pool and its data.
	expect(result).toMatchObject({ type: 'failure', status: 409 });
	expect(result.data).toContain('This pool has a resolved bet.');
	expect(await poolRows(poolId, betIds)).toEqual(before);
	await page.reload();
	await expect(memberScore.getByRole('cell')).toHaveText(['1', '1', '0']);
});

test('52.5 a non-Creator cannot delete the Pool and the deletion action returns 403', async ({ page }) => {
	// Given a Member who is not the Creator of a Pool with unresolved Bets.
	const { member, poolId, betIds, path } = await setupPool();
	await openAs(page, path, member.email);
	await expect(betCard(page, winner)).toBeVisible();
	const before = await poolRows(poolId, betIds);

	// When the Member looks for the button and submits the deletion action anyway.
	await expect(page.getByRole('button', { name: 'Delete pool', exact: true })).toHaveCount(0);
	const result = await postDeleteAction(page);

	// Then the action reports the API refusal and preserves the Pool and its data.
	expect(result).toMatchObject({ type: 'failure', status: 403 });
	expect(result.data).toContain("Only the pool's creator can delete the pool.");
	expect(await poolRows(poolId, betIds)).toEqual(before);
});
