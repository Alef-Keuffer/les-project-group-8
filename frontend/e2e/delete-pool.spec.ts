import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import type { Pool } from '#lib/types.ts';
import { logIn, PASSWORD, waitForHydration } from './account.ts';
import { betCard } from './pool.ts';
import { poolRows, resolve, seedBet, seedPick, seedPool, seedUnresolvedTextBets, seedUser } from './seed.ts';
import { API_URL } from './servers.ts';

// US52: Delete a Pool.
declare const process: { env: Record<string, string | undefined> };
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

async function apiHeaders(email: string) {
	const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
		auth: { persistSession: false }
	});
	const { data, error } = await supabase.auth.signInWithPassword({ email, password: PASSWORD });
	if (error) throw error;
	return { Authorization: `Bearer ${data.session.access_token}` };
}

async function deletePoolAs(request: APIRequestContext, path: string, email: string) {
	return request.delete(`${API_URL}/api${path}`, { headers: await apiHeaders(email) });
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

test('52.4 one resolved Bet hides Delete pool and Flask refuses deletion with 409', async ({ page, request }) => {
	// Given a closed Pool with one resolved Bet and one unresolved Bet.
	const { creator, member, poolId, betIds, winnerBet, path } = await setupPool({ closed: true });
	const resolution = await request.post(`${API_URL}/api${path}/bets/${winnerBet.id}/resolve`, {
		headers: await apiHeaders(creator.email),
		data: { winning_outcome_id: winnerBet.outcomes.Home }
	});
	expect(resolution.status()).toBe(200);
	await openAs(page, path, creator.email);
	await expect(betCard(page, winner).getByText(/winning outcome: Home/)).toBeVisible();
	await expect(betCard(page, penalties).getByRole('button', { name: 'Resolve bet' })).toBeVisible();
	const before = await poolRows(poolId, betIds);
	const recordUrl = `${API_URL}/api/users/${member.id}/record?pool=${poolId}`;
	const recordBefore = await request.get(recordUrl);
	expect(recordBefore.status()).toBe(200);
	const record = await recordBefore.json();
	expect(record.wins).toBe(1);

	// When the Creator looks for the button and calls DELETE directly.
	const manage = managePool(page);
	await expect(manage).toBeVisible();
	await expect(manage.getByRole('button', { name: 'Delete pool', exact: true })).toHaveCount(0);
	const response = await deletePoolAs(request, path, creator.email);

	// Then Flask returns the conflict and preserves the Pool and its data.
	expect(response.status()).toBe(409);
	expect(await response.json()).toEqual({ error: 'This pool has a resolved bet.' });
	expect(await poolRows(poolId, betIds)).toEqual(before);
	const recordAfter = await request.get(recordUrl);
	expect(recordAfter.status()).toBe(200);
	expect(await recordAfter.json()).toEqual(record);
});

test('52.4 a Pool over the embedded Bet limit uses database deletion eligibility', async ({ request }) => {
	// Given a closed Pool with 1000 unresolved Bets and one resolved Bet.
	const creator = await seedUser();
	const poolId = await seedPool(creator.id);
	await seedUnresolvedTextBets(poolId, 1000);
	const resolvedBet = await seedBet(poolId, ['Home', 'Away'], winner);
	await resolve(resolvedBet, 'Home');
	const url = `${API_URL}/api/pools/${poolId}`;
	const headers = await apiHeaders(creator.email);

	// When the Creator fetches the Pool and attempts to delete it directly.
	const response = await request.get(url, { headers });
	const deletion = await request.delete(url, { headers });

	// Then the newest, resolved Bet is outside the capped list, and DELETE still refuses.
	expect(response.status()).toBe(200);
	const pool: Pool = await response.json();
	expect(pool.bets).toHaveLength(1000);
	expect(pool.bets.some((bet) => bet.id === resolvedBet.id)).toBe(false);
	expect(pool.can_delete).toBe(false);
	expect(deletion.status()).toBe(409);
	expect(await deletion.json()).toEqual({ error: 'This pool has a resolved bet.' });
});

test('52.5 a non-Creator cannot delete the Pool and Flask returns 403', async ({ page, request }) => {
	// Given a Member who is not the Creator of a Pool with unresolved Bets.
	const { member, poolId, betIds, path } = await setupPool();
	await openAs(page, path, member.email);
	await expect(betCard(page, winner)).toBeVisible();
	const before = await poolRows(poolId, betIds);

	// When the Member looks for the button and calls DELETE directly.
	await expect(page.getByRole('button', { name: 'Delete pool', exact: true })).toHaveCount(0);
	const response = await deletePoolAs(request, path, member.email);

	// Then Flask returns the refusal and preserves the Pool and its data.
	expect(response.status()).toBe(403);
	expect(await response.json()).toEqual({ error: "Only the pool's creator can delete the pool." });
	expect(await poolRows(poolId, betIds)).toEqual(before);
});
