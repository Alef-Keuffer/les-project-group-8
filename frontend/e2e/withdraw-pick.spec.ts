import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { logIn, PASSWORD, waitForHydration } from './account.ts';
import { betCard, closePool, pickOutcome, resolve, setPoolLockAt, WINNER } from './pool.ts';
import { seedBet, seedMember, seedPick, seedPool, seedUser } from './seed.ts';

// US56: Withdraw a Pick.
const DAY_MS = 86_400_000;

declare const process: { env: Record<string, string | undefined> }; // no @types/node here

async function openAs(page: Page, email: string, path: string): Promise<void> {
	await page.goto('/login');
	await logIn(page, email);
	await page.waitForURL('/');
	await page.goto(path);
	await waitForHydration(page);
}

test('56.1 a Member can withdraw a Pick on an open Bet and pick again', async ({ page }) => {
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

	const save = card.getByRole('button', { name: 'Save pick', exact: true });
	await expect(save).toBeVisible();
	await expect(card.getByText('Saved: Home')).toHaveCount(0);
	await expect(withdraw).toHaveCount(0);
	await page.reload();
	await waitForHydration(page);
	await expect(save).toBeVisible();
	await expect(card.getByText('Saved: Home')).toHaveCount(0);

	await pickOutcome(page, WINNER.statement, 'Away');
});

test('56.2 past the Bet lock, Withdraw disappears and the API refuses to remove the Pick', async ({ page, request }) => {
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

	const auth = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
		auth: { persistSession: false }
	});
	const { data, error } = await auth.auth.signInWithPassword({ email: member.email, password: PASSWORD });
	if (error) throw error;
	const response = await request.delete(
		`${process.env.E2E_API_URL}/api${path}/bets/${bet.id}/picks/me`,
		{ headers: { Authorization: `Bearer ${data.session.access_token}` } }
	);
	expect(response.status()).toBe(409);
	expect(await response.json()).toEqual({ error: 'Picks are locked for this bet.' });

	await page.reload();
	await expect(card.getByText('Your pick: Home', { exact: true })).toBeVisible();
});

test('56.3 a withdrawn Pick counts in no Record or Leaderboard when the Bet is resolved', async ({ page, browser }) => {
	const [creator, member] = await Promise.all([seedUser(), seedUser()]);
	const poolId = await seedPool(creator.id, { deadlineInMs: DAY_MS });
	const bet = await seedBet(poolId, WINNER.options, WINNER.statement);
	await Promise.all([seedPick(bet, creator.id, 'Home'), seedPick(bet, member.id, 'Home')]);

	const path = `/pools/${poolId}`;
	await openAs(page, member.email, path);
	const card = betCard(page, WINNER.statement);
	await expect(card.getByText('Saved: Home')).toBeVisible();
	await card.getByRole('button', { name: 'Withdraw', exact: true }).click();
	await expect(card.getByRole('button', { name: 'Save pick', exact: true })).toBeVisible();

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
