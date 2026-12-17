import { expect, test } from './ac-tags.ts';
import type { Browser, Locator, Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import { addBet, betCard, closePool, createPool, GOALS, join, openManagePool, pickOutcome, resolve, setBetTimes, setPoolLockAt, WINNER, type NewBet } from './pool.ts';
import { logInAsNewUser, seedBet, seedPool, seedUser } from './seed.ts';

// US47: Per-Bet lock and deadline (ADR 0016). Every Pool closes 15 Jun 2030, 12:30 (createPool);
// times the UI refuses, such as past ones, go through the database with setBetTimes.

test.use({ timezoneId: 'Asia/Kolkata' });

const PAST = '2026-05-31T12:00:00Z';
// A Bet's own times in the browser's zone, as the form takes them: the day before the Pool closes.
const BET_LOCK = '2030-06-14T18:00';
const BET_DEADLINE = '2030-06-14T20:00';

async function person(browser: Browser): Promise<{ page: Page; name: string }> {
	const page = await (await browser.newContext()).newPage();
	return { page, ...(await logInAsNewUser(page)) };
}

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

async function creatorsPool(page: Page): Promise<string> {
	await logInAsNewUser(page);
	return createPool(page, `Matchday ${crypto.randomUUID().slice(0, 8)}`, '');
}

/** Fills the Add bet form's own times, then adds `bet`. */
async function addBetWithTimes(page: Page, bet: NewBet, times: { lock?: string; deadline?: string }): Promise<void> {
	if (times.lock) await page.getByLabel('Bet pick lock (optional)').fill(times.lock);
	if (times.deadline) await page.getByLabel('Bet deadline (optional)').fill(times.deadline);
	await addBet(page, bet);
}

const badge = (scope: Page | Locator, status: 'Open' | 'Locked' | 'Closed') => scope.getByText(status, { exact: true });
const pickForm = (card: Locator) => card.getByRole('combobox', { name: 'Your pick' }).or(card.getByRole('radio'));

test('47.1 a Bet added with its own lock time and deadline shows them', { tag: '@ac:47.1' }, async ({ page }) => {
	await creatorsPool(page);

	await addBetWithTimes(page, WINNER, { lock: BET_LOCK, deadline: BET_DEADLINE });

	const card = betCard(page, WINNER.statement);
	await expect(badge(card, 'Open')).toBeVisible();
	await expect(card.getByText('Picks lock 14 Jun 2030, 18:00', { exact: true })).toBeVisible();
	await expect(card.getByText('Closes 14 Jun 2030, 20:00', { exact: true })).toBeVisible();
});

test("47.2 a Bet time later than the Pool's deadline, or a Bet lock later than the Bet's deadline, is refused with an error", { tag: '@ac:47.2' }, async ({
	page
}) => {
	await creatorsPool(page);
	const form = page.getByRole('region', { name: 'Add a bet' });
	await page.getByLabel('Bet statement').fill(WINNER.statement);
	for (const [i, option] of WINNER.options.slice(0, 2).entries()) await page.getByLabel(`Option ${i + 1}`, { exact: true }).fill(option);

	await page.getByLabel('Bet deadline (optional)').fill('2030-06-16T12:00');
	await page.getByRole('button', { name: 'Add bet' }).click();
	await expect(form.getByText(/must be no later than the pool's deadline/)).toBeVisible();

	await page.getByLabel('Bet deadline (optional)').fill('');
	await page.getByLabel('Bet pick lock (optional)').fill('2030-06-16T12:00');
	await page.getByRole('button', { name: 'Add bet' }).click();
	await expect(form.getByText(/'lock_at' must be no later than/)).toBeVisible();

	await page.getByLabel('Bet pick lock (optional)').fill(BET_DEADLINE);
	await page.getByLabel('Bet deadline (optional)').fill(BET_LOCK);
	await page.getByRole('button', { name: 'Add bet' }).click();
	await expect(form.getByText("Pick lock must be no later than the bet's deadline.")).toBeVisible();

	await expect(betCard(page, WINNER.statement)).toHaveCount(0);
});

test("47.3 when a Bet's own lock time passes, its Picks freeze while the Pool's other Bets stay open", { tag: '@ac:47.3' }, async ({
	page,
	browser
}) => {
	const path = await creatorsPool(page);
	await addBetWithTimes(page, WINNER, { lock: BET_LOCK });
	await addBet(page, GOALS);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Home');

	await setBetTimes(path, WINNER.statement, { lock_at: PAST });
	await open(ben.page, path);

	const winner = betCard(ben.page, WINNER.statement);
	await expect(badge(winner, 'Locked')).toBeVisible();
	await expect(winner.getByText('Picks are locked.')).toBeVisible();
	await expect(winner.getByText('Your pick: Home')).toBeVisible();
	await expect(pickForm(winner)).toHaveCount(0);
	await expect(badge(ben.page, 'Open')).toBeVisible(); // the Pool's own badge
	await pickOutcome(ben.page, GOALS.statement, '2–3');
});

test("47.4 when a Bet's own deadline passes, it is closed and the Creator can resolve it while the Pool's other Bets stay open", { tag: '@ac:47.4' }, async ({
	page,
	browser
}) => {
	const path = await creatorsPool(page);
	await addBetWithTimes(page, WINNER, { deadline: BET_DEADLINE });
	await addBet(page, GOALS);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Home');

	await setBetTimes(path, WINNER.statement, { deadline: PAST });
	await open(page, path);

	const winner = betCard(page, WINNER.statement);
	await expect(badge(winner, 'Closed')).toBeVisible();
	await expect(winner.getByText('Awaiting resolution')).toBeVisible();
	await resolve(page, WINNER.statement, 'Home');
	await expect(badge(page, 'Open')).toBeVisible(); // the Pool's own badge

	await open(ben.page, path);
	await pickOutcome(ben.page, GOALS.statement, '0–1');
});

test("47.5 a Bet whose own times are later than the Pool's follows the Pool's earlier lock and deadline, by time or by the now buttons", { tag: '@ac:47.5' }, async ({
	page
}) => {
	const path = await creatorsPool(page);
	await addBetWithTimes(page, WINNER, { lock: '2030-06-15T10:00', deadline: '2030-06-15T12:00' });
	await addBet(page, GOALS);
	const winner = betCard(page, WINNER.statement);
	await expect(badge(winner, 'Open')).toBeVisible();

	// By time: the Pool's lock, then its deadline, pass first.
	await setPoolLockAt(path);
	await open(page, path);
	await expect(badge(winner, 'Locked')).toBeVisible();
	await closePool(path);
	await open(page, path);
	await expect(badge(winner, 'Closed')).toBeVisible();

	// By the Pool's "now" buttons, on a fresh Pool.
	const second = await createPool(page, `Matchday ${crypto.randomUUID().slice(0, 8)}`, '');
	await addBetWithTimes(page, WINNER, { lock: '2030-06-15T10:00', deadline: '2030-06-15T12:00' });
	const manage = await openManagePool(page);
	await manage.getByRole('button', { name: 'Lock picks now' }).click();
	await page.getByRole('form', { name: 'Lock picks now?' }).getByRole('button', { name: 'Confirm lock' }).click();
	await expect(badge(page, 'Locked')).toBeVisible(); // the Pool's own badge
	await open(page, second);
	await expect(badge(winner, 'Locked')).toBeVisible();

	await openManagePool(page);
	await manage.getByRole('button', { name: 'Close picking now' }).click();
	await page.getByRole('form', { name: 'Close picking now?' }).getByRole('button', { name: 'Confirm close' }).click();
	await expect(badge(page, 'Closed')).toBeVisible(); // the Pool's own badge
	await open(page, second);
	await expect(badge(winner, 'Closed')).toBeVisible();
});

test('47.6 on an open Bet, "Lock picks now" or "Close picking now" on its card, once confirmed, locks or closes only that Bet', { tag: '@ac:47.6' }, async ({
	page,
	browser
}) => {
	const path = await creatorsPool(page);
	await addBet(page, WINNER);
	await addBet(page, GOALS);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Home');
	await expect(ben.page.getByRole('button', { name: /^(Lock picks|Close picking) now$/ })).toHaveCount(0);

	const winner = betCard(page, WINNER.statement);
	await winner.getByRole('button', { name: 'Lock picks now' }).click();
	await winner.getByRole('form', { name: 'Lock picks on this bet now?' }).getByRole('button', { name: 'Confirm lock' }).click();
	await expect(badge(winner, 'Locked')).toBeVisible();
	await expect(winner.getByRole('button', { name: 'Lock picks now' })).toHaveCount(0);

	await open(ben.page, path);
	await expect(betCard(ben.page, WINNER.statement).getByText('Picks are locked.')).toBeVisible();
	await pickOutcome(ben.page, GOALS.statement, '2–3');

	await winner.getByRole('button', { name: 'Close picking now' }).click();
	await winner.getByRole('form', { name: 'Close picking on this bet now?' }).getByRole('button', { name: 'Confirm close' }).click();
	await expect(badge(winner, 'Closed')).toBeVisible();
	await expect(winner.getByText('Awaiting resolution')).toBeVisible();
	await expect(winner.getByRole('button', { name: /^(Lock picks|Close picking) now$/ })).toHaveCount(0);
	await expect(badge(page, 'Open')).toBeVisible(); // the Pool's own badge
	await expect(betCard(page, GOALS.statement).getByRole('button', { name: 'Lock picks now' })).toBeVisible();

	await open(ben.page, path);
	await pickOutcome(ben.page, GOALS.statement, '0–1');
});

test("47.7 before a Bet's deadline the Creator moves or clears its times; after it they can't", { tag: '@ac:47.7' }, async ({ page }) => {
	const path = await creatorsPool(page);
	await addBetWithTimes(page, WINNER, { lock: BET_LOCK, deadline: BET_DEADLINE });
	const card = betCard(page, WINNER.statement);

	await card.getByRole('button', { name: 'Edit', exact: true }).click();
	await card.getByLabel('Bet deadline (optional)').fill('2030-06-15T10:00');
	await card.getByRole('button', { name: 'Clear lock' }).click();
	await card.getByRole('button', { name: 'Save changes' }).click();
	await expect(card.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();
	await open(page, path);
	await expect(card.getByText('Closes 15 Jun 2030, 10:00', { exact: true })).toBeVisible();
	await expect(card.getByText(/^Picks lock /)).toHaveCount(0);

	await setBetTimes(path, WINNER.statement, { deadline: PAST });
	await open(page, path);
	await expect(badge(card, 'Closed')).toBeVisible();
	await expect(card.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);

	// The Creator posts the edit anyway, as a crafted request would.
	const betId = await card.locator('input[name="bet_id"]').first().inputValue();
	const result = await page.evaluate((id) => {
		const body = new FormData();
		body.set('bet_id', id);
		body.set('structure_locked', '1');
		body.set('statement', 'Who wins the final?');
		body.set('deadline', '2030-06-15T10:00:00Z');
		return fetch('?/updateBet', { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } })
			.then((res) => res.json())
			.then((data: { type: string; status?: number; data?: string }) => [data.type, data.status, data.data]);
	}, betId);
	expect(result.slice(0, 2)).toEqual(['failure', 409]);
	expect(result[2]).toContain('Closed bets cannot be edited.');
	await open(page, path);
	await expect(badge(card, 'Closed')).toBeVisible();
});

test('47.8 a Pool with one closed Bet shows the Leaderboard to anyone', { tag: '@ac:47.8' }, async ({ page, browser }) => {
	const path = await creatorsPool(page);
	await addBetWithTimes(page, WINNER, { deadline: BET_DEADLINE });
	await addBet(page, GOALS);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Home');
	const carla = await person(browser);
	await open(carla.page, path);
	await expect(carla.page.getByRole('region', { name: 'Leaderboard' })).toHaveCount(0);

	await setBetTimes(path, WINNER.statement, { deadline: PAST });
	await open(carla.page, path);
	const board = carla.page.getByRole('region', { name: 'Leaderboard' });
	await expect(board).toBeVisible();
	await expect(board.getByRole('row').filter({ hasText: ben.name })).toBeVisible();
	await expect(badge(carla.page, 'Open')).toBeVisible(); // the Pool's own badge
});

test('47.9 a Bet made before this story has no times of its own and follows its Pool', { tag: '@ac:47.9' }, async ({ page }) => {
	const creator = await seedUser();
	await logInAsNewUser(page);
	// Straight to the database, as Bets were before US47: no lock_at or deadline of their own.
	const poolId = await seedPool(creator.id, { deadlineInMs: 30 * 86_400_000 });
	await seedBet(poolId, ['Home', 'Away'], WINNER.statement);
	const path = `/pools/${poolId}`;

	await open(page, path);
	const card = betCard(page, WINNER.statement);
	await expect(card).toBeVisible();
	await expect(card.getByText(/^(Picks lock|Closes) /)).toHaveCount(0);
	await expect(badge(card, 'Open')).toHaveCount(0);
	await expect(badge(page, 'Open')).toBeVisible();

	await closePool(path);
	await open(page, path);
	await expect(badge(page, 'Closed')).toBeVisible();
	await expect(card.getByText('Picks are closed.')).toBeVisible();
});
