import { expect, test } from './ac-tags.ts';
import type { Page } from '@playwright/test';
import { logIn } from './account.ts';
import { resolve, seedBet, seedPick, seedPool, seedUser } from './seed.ts';

async function openPoolAs(page: Page, email: string, poolId: string): Promise<void> {
	await page.goto('/login');
	await logIn(page, email);
	await page.waitForURL('/');
	await page.goto(`/pools/${poolId}`);
}

/** Each Leaderboard row as [rank, participant, wins, losses]. */
function leaderboardRows(page: Page): Promise<string[][]> {
	return page
		.getByRole('region', { name: 'Leaderboard' })
		.locator('tbody tr')
		.evaluateAll((rows) => rows.map((row) => [...row.children].map((cell) => cell.textContent!.trim())));
}

test('24.1, 31.1, 31.2, 31.3 after the deadline, a User sees every Record, ranked by wins then fewer losses, with ties sharing a rank', { tag: ['@ac:24.1', '@ac:31.1', '@ac:31.2', '@ac:31.3'] }, async ({
	page
}) => {
	const [top, tiedA, tiedB, viewer] = await Promise.all([seedUser(), seedUser(), seedUser(), seedUser()]);
	const poolId = await seedPool(top.id);
	const derby = await seedBet(poolId, ['Home', 'Away']);
	const goals = await seedBet(poolId, ['Yes', 'No']);
	await Promise.all([
		seedPick(derby, top.id, 'Home'),
		seedPick(goals, top.id, 'Yes'),
		seedPick(derby, tiedA.id, 'Home'),
		seedPick(derby, tiedB.id, 'Home'),
		seedPick(derby, viewer.id, 'Home'),
		seedPick(goals, viewer.id, 'No')
	]);
	await Promise.all([resolve(derby, 'Home'), resolve(goals, 'Yes')]);

	await openPoolAs(page, viewer.email, poolId);

	const rows = await leaderboardRows(page);
	expect(rows[0]).toEqual(['1', top.name, '2', '0']);
	// Equal Records share rank 2 in either order; the next rank is 4, not 3.
	expect(rows.slice(1, 3)).toEqual(
		expect.arrayContaining([
			['2', tiedA.name, '1', '0'],
			['2', tiedB.name, '1', '0']
		])
	);
	expect(rows[3]).toEqual(['4', `${viewer.name} (you)`, '1', '1']);
	expect(rows).toHaveLength(4);
});

test('31.4 after the deadline, a Pool with no Picks shows an empty Leaderboard', { tag: '@ac:31.4' }, async ({ page }) => {
	const viewer = await seedUser();
	const poolId = await seedPool(viewer.id);
	await resolve(await seedBet(poolId, ['Home', 'Away']), 'Home');

	await openPoolAs(page, viewer.email, poolId);

	const leaderboard = page.getByRole('region', { name: 'Leaderboard' });
	await expect(leaderboard.getByText('No picks in this pool yet.')).toBeVisible();
	await expect(leaderboard.getByRole('table')).toBeHidden();
});

test('31.6 before the deadline, a Pool with Picks shows no Leaderboard', { tag: '@ac:31.6' }, async ({ page }) => {
	const viewer = await seedUser();
	const poolId = await seedPool(viewer.id, { deadlineInMs: 86_400_000 });
	await seedPick(await seedBet(poolId, ['Home', 'Away']), viewer.id, 'Home');

	await openPoolAs(page, viewer.email, poolId);

	await expect(page.getByRole('heading', { name: 'Bets' })).toBeVisible();
	await expect(page.getByRole('region', { name: 'Leaderboard' })).toHaveCount(0);
});
