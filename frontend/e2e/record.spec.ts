import { expect, test } from './ac-tags.ts';
import type { Page } from '@playwright/test';
import { logIn, waitForHydration } from './account.ts';
import { poolName, resolve, seedBet, seedMember, seedPick, seedPool, seedRecord, seedUser } from './seed.ts';

// US34: a User's Record over the Pools they played, opened from their name, and the US32 rules it
// keeps. "Not yet revealed" in 34.10 waits for reveals (US48).

const DAY_MS = 86_400_000;
type User = Awaited<ReturnType<typeof seedUser>>;

async function logInAs(page: Page, user: User): Promise<void> {
	await page.goto('/login');
	await logIn(page, user.email);
	await page.waitForURL('/');
}

async function openRecord(page: Page, user: User): Promise<void> {
	await page.goto(`/record/${user.id}`);
	await waitForHydration(page);
}

/** Pool names that sort in the order of their first letter, as the Record lists them. */
function names(...letters: string[]): string[] {
	const tag = crypto.randomUUID().slice(0, 8);
	return letters.map((letter) => `${letter} ${tag}`);
}

/** The Record's figures: Pool wins, Accuracy, wins and losses. */
const figures = (page: Page) => page.getByRole('definition');

/** The Pools the Record covers, as its "Over N Pools" list names them. */
const covered = (page: Page) => page.getByRole('region', { name: /^Over \d+ Pools?$/ }).getByRole('listitem');

const filters = (page: Page) => page.getByRole('navigation', { name: 'Pools to count' });

/** Opens Choose Pools, unless it is open, and returns the Pools it offers. */
async function offeredPools(page: Page) {
	const chooser = page.getByRole('group', { name: 'Pools' });
	if (!(await chooser.isVisible())) await page.getByText('Choose Pools').click();
	return chooser.locator('label');
}

test('34.1, 34.8 a Record opens on every closed Pool the User picked in, selected, named and counted', { tag: ['@ac:34.1', '@ac:34.8'] }, async ({
	page
}) => {
	const ana = await seedUser();
	const [nameA, nameB, nameC, nameD] = names('A', 'B', 'C', 'D');
	const [poolA, poolB, , poolD] = await Promise.all([
		seedPool(ana.id, { name: nameA }),
		seedPool(ana.id, { name: nameB }),
		seedPool(ana.id, { name: nameC }), // closed, without a Pick of hers
		seedPool(ana.id, { name: nameD, deadlineInMs: DAY_MS })
	]);
	await seedRecord(poolA, ana.id, 2, 1);
	await seedRecord(poolB, ana.id, 1, 2);
	await seedPick(await seedBet(poolD, ['Home', 'Away']), ana.id, 'Home');

	await openRecord(page, ana);

	await expect(page.getByRole('heading', { name: ana.name, level: 1 })).toBeVisible();
	await expect(covered(page)).toHaveText([nameA, nameB]);
	await expect(figures(page)).toHaveText(['2 of 2', '50%', '3', '3']);
	await expect(await offeredPools(page)).toHaveText([nameA, nameB]);
	await expect(page.getByRole('checkbox', { name: nameA })).toBeChecked();
	await expect(page.getByRole('checkbox', { name: nameB })).toBeChecked();
});

test('34.2 a User without a Pick in a closed Pool has no Pools to show yet', { tag: '@ac:34.2' }, async ({ page }) => {
	const ana = await seedUser();
	const open = await seedPool(ana.id, { deadlineInMs: DAY_MS });
	await seedPick(await seedBet(open, ['Home', 'Away']), ana.id, 'Home');

	await openRecord(page, ana);

	await expect(page.getByRole('status')).toContainText(`${ana.name} has no Pools to show yet.`);
	await expect(page.getByText('Choose Pools')).toHaveCount(0);
	await expect(figures(page)).toHaveCount(0);
});

test('34.3, 34.7 my name in the header opens my own Record, with a link to my account and no filters', { tag: ['@ac:34.3', '@ac:34.7'] }, async ({
	page
}) => {
	const me = await seedUser();
	await seedRecord(await seedPool(me.id), me.id, 1, 0);
	await logInAs(page, me);

	await page.getByRole('banner').getByRole('link', { name: me.name, exact: true }).click();

	await page.waitForURL(`/record/${me.id}`);
	await expect(page.getByRole('heading', { name: me.name, level: 1 })).toBeVisible();
	await expect(page.getByText('Your record')).toBeVisible();
	await expect(figures(page)).toHaveText(['1 of 1', '100%', '1', '0']);
	await expect(filters(page)).toHaveCount(0);
	await page.getByRole('link', { name: 'Edit account' }).click();
	await expect(page.getByRole('heading', { name: 'Your account' })).toBeVisible();
});

test('34.4, 34.7 logged out, the header links to no Record, and a Record has no filters', { tag: ['@ac:34.4', '@ac:34.7'] }, async ({ page }) => {
	const ana = await seedUser();
	await seedRecord(await seedPool(ana.id), ana.id, 1, 0);

	await openRecord(page, ana);

	await expect(page.getByRole('banner').locator('a[href^="/record/"]')).toHaveCount(0);
	await expect(figures(page)).toHaveText(['1 of 1', '100%', '1', '0']);
	await expect(filters(page)).toHaveCount(0);
});

test('34.5 an unlisted Pool counts only for its Members, and nothing reveals it to others', { tag: '@ac:34.5' }, async ({
	browser,
	page
}) => {
	const [ana, member, outsider] = await Promise.all([seedUser(), seedUser(), seedUser()]);
	const [nameA, nameU] = names('A', 'U');
	const [listed, unlisted] = await Promise.all([
		seedPool(ana.id, { name: nameA }),
		seedPool(ana.id, { name: nameU, listed: false })
	]);
	await seedRecord(listed, ana.id, 1, 0);
	await seedRecord(unlisted, ana.id, 0, 1);
	await seedMember(unlisted, member.id);

	await logInAs(page, member);
	await openRecord(page, ana);
	await expect(covered(page)).toHaveText([nameA, nameU]);
	await expect(figures(page).nth(1)).toHaveText('50%');

	for (const viewer of [outsider, null]) {
		const context = await browser.newContext();
		const other = await context.newPage();
		if (viewer) await logInAs(other, viewer);
		await openRecord(other, ana);
		await expect(covered(other)).toHaveText([nameA]);
		await expect(figures(other).nth(1)).toHaveText('100%');
		await expect(other.getByText(nameU)).toHaveCount(0);
		await context.close();
	}
});

test('34.6 another User’s Record narrows to listed Pools, then to the Pools we played together', { tag: '@ac:34.6' }, async ({ page }) => {
	const [ana, me] = await Promise.all([seedUser(), seedUser()]);
	const [nameA, nameB, nameU] = names('A', 'B', 'U');
	const [poolA, poolB, poolU] = await Promise.all([
		seedPool(ana.id, { name: nameA }),
		seedPool(ana.id, { name: nameB }),
		seedPool(ana.id, { name: nameU, listed: false })
	]);
	for (const pool of [poolA, poolB, poolU]) await seedRecord(pool, ana.id, 1, 0);
	for (const pool of [poolB, poolU]) await seedRecord(pool, me.id, 0, 1); // a Pick makes me a Member

	await logInAs(page, me);
	await openRecord(page, ana);
	await expect(covered(page)).toHaveText([nameA, nameB, nameU]);

	await filters(page).getByRole('link', { name: 'Listed' }).click();
	await expect(filters(page).getByRole('link', { name: 'Listed' })).toHaveAttribute('aria-current', 'true');
	await expect(covered(page)).toHaveText([nameA, nameB]);
	await expect(await offeredPools(page)).toHaveText([nameA, nameB]);

	await filters(page).getByRole('link', { name: 'Played together' }).click();
	await expect(covered(page)).toHaveText([nameB, nameU]);
	await expect(await offeredPools(page)).toHaveText([nameB, nameU]);

	await page.reload();
	await expect(covered(page)).toHaveText([nameB, nameU]);
});

test('32.3, 34.9 a Record with no resolved Pick shows 0 wins, 0 losses and no Accuracy', { tag: ['@ac:32.3', '@ac:34.9'] }, async ({ page }) => {
	const ana = await seedUser();
	const pool = await seedPool(ana.id);
	await seedPick(await seedBet(pool, ['Home', 'Away']), ana.id, 'Home'); // unresolved

	await openRecord(page, ana);

	await expect(figures(page)).toHaveText(['0 of 0', '—', '0', '0']);
});

test('34.10 Pool wins count first place, alone or tied, in resolved Pools only', { tag: '@ac:34.10' }, async ({ page }) => {
	const [ana, carla] = await Promise.all([seedUser(), seedUser()]);
	// Ana's and Carla's [wins, losses] in each Pool: Ana first alone, tied first, second, then
	// first in a Pool with a Bet still unresolved.
	const records = [
		[[2, 0], [1, 0]],
		[[1, 0], [1, 0]],
		[[0, 1], [1, 0]],
		[[1, 0], [0, 1]]
	];
	const pools = await Promise.all(records.map(() => seedPool(ana.id)));
	for (const [i, [[anaWins, anaLosses], [carlaWins, carlaLosses]]] of records.entries()) {
		await seedRecord(pools[i], ana.id, anaWins, anaLosses);
		await seedRecord(pools[i], carla.id, carlaWins, carlaLosses);
	}
	await seedBet(pools[3], ['Home', 'Away']);

	await openRecord(page, ana);

	await expect(figures(page)).toHaveText(['2 of 3', '80%', '4', '1']);
});

test('34.11 every name on a Pool’s page and in its Members list leads to that User’s Record', { tag: '@ac:34.11' }, async ({ page }) => {
	const [ana, bruno, me] = await Promise.all([seedUser(), seedUser(), seedUser()]);
	const poolId = await seedPool(ana.id);
	const bet = await seedBet(poolId, ['Home', 'Away']);
	await seedPick(bet, bruno.id, 'Home');
	await resolve(bet, 'Home');
	const brunoIn = (scope: string) =>
		page.getByRole('region', { name: scope }).getByRole('link', { name: bruno.name, exact: true });

	await logInAs(page, me);
	await page.goto(`/pools/${poolId}`);
	await waitForHydration(page);

	await expect(page.getByText(`By ${ana.name}`).getByRole('link')).toHaveAttribute('href', `/record/${ana.id}`);
	await expect(brunoIn('Leaderboard')).toHaveAttribute('href', `/record/${bruno.id}`);
	await expect(brunoIn("Everyone's picks")).toHaveAttribute('href', `/record/${bruno.id}`);
	await page.goto(`/pools/${poolId}/members`);
	await waitForHydration(page);
	await brunoIn('Current members').click();
	await page.waitForURL(`/record/${bruno.id}`);
	await expect(page.getByRole('heading', { name: bruno.name, level: 1 })).toBeVisible();
});

test('32.6, 34.12 a Record cannot be asked for over no Pools', { tag: ['@ac:32.6', '@ac:34.12'] }, async ({ page }) => {
	const ana = await seedUser();
	await seedRecord(await seedPool(ana.id), ana.id, 1, 0);
	await openRecord(page, ana);

	await offeredPools(page);
	await page.getByRole('checkbox').uncheck();

	await expect(page.getByRole('button', { name: 'Show record' })).toBeDisabled();
	await expect(page.getByText('Choose at least one Pool.')).toBeVisible();
});

test('32.1, 32.5 choosing Pools narrows the Record to them, and Back to all covers every Pool again', { tag: ['@ac:32.1', '@ac:32.5'] }, async ({
	page
}) => {
	const ana = await seedUser();
	const [nameA, nameB] = names('A', 'B');
	const [poolA, poolB] = await Promise.all([seedPool(ana.id, { name: nameA }), seedPool(ana.id, { name: nameB })]);
	await seedRecord(poolA, ana.id, 2, 1);
	await seedRecord(poolB, ana.id, 1, 2);
	await openRecord(page, ana);

	await offeredPools(page);
	await page.getByRole('checkbox', { name: nameB }).uncheck();
	await page.getByRole('button', { name: 'Show record' }).click();

	await expect(covered(page)).toHaveText([nameA]);
	await expect(figures(page)).toHaveText(['1 of 1', '67%', '2', '1']);
	await page.getByRole('link', { name: 'Back to all' }).click();
	await expect(covered(page)).toHaveText([nameA, nameB]);
	await expect(figures(page)).toHaveText(['2 of 2', '50%', '3', '3']);
});

test('32.7 a Pool still before its deadline is rejected with an explanation and no Record', { tag: '@ac:32.7' }, async ({ page }) => {
	const ana = await seedUser();
	const open = await seedPool(ana.id, { deadlineInMs: DAY_MS });
	const name = await poolName(open);
	await seedPick(await seedBet(open, ['Home', 'Away']), ana.id, 'Home');

	// An open Pool is never on offer, so ask for it in the URL.
	await page.goto(`/record/${ana.id}?pool=${open}`);

	await expect(page.getByRole('alert')).toHaveText(
		`Pool '${name}' is still open; its Record is not available before its deadline.`
	);
	await expect(figures(page)).toHaveCount(0);
});
