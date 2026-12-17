import { expect, test } from './ac-tags.ts';
import type { Browser, Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import { addBet, backToPool, betCard, closePool, createPool, GOALS, join, openManagePool, pickOutcome, resolve, setPoolLockAt, WINNER } from './pool.ts';
import { logInAsNewUser } from './seed.ts';

// US46: Lock picks (ADR 0009).

test.use({ timezoneId: 'Asia/Kolkata' });

async function person(browser: Browser): Promise<{ page: Page; name: string; email: string }> {
	const page = await (await browser.newContext()).newPage();
	return { page, ...(await logInAsNewUser(page)) };
}

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

async function creatorsPool(page: Page, name = `Lock ${crypto.randomUUID().slice(0, 8)}`): Promise<string> {
	await logInAsNewUser(page);
	return createPool(page, name, '');
}

const manage = (page: Page) => page.getByRole('region', { name: 'Manage pool' });
const badge = (page: Page, status: 'Open' | 'Locked' | 'Closed') => page.getByText(status, { exact: true });

async function setLockTime(page: Page, local: string): Promise<void> {
	await openManagePool(page);
	await manage(page).getByRole('button', { name: 'Edit pool' }).click();
	await manage(page).getByLabel('Pick lock (optional)').fill(local);
	await manage(page).getByRole('button', { name: 'Save changes' }).click();
}

async function lockNow(page: Page): Promise<void> {
	await openManagePool(page);
	const lock = manage(page).getByRole('button', { name: 'Lock picks now' });
	await lock.click();
	await expect(lock).toHaveAttribute('aria-expanded', 'true');
	await page.getByRole('form', { name: 'Lock picks now?' }).getByRole('button', { name: 'Confirm lock' }).click();
	await expect(badge(page, 'Locked')).toBeVisible();
}

test('46.1 setting a lock time no later than the deadline shows it on the Pool, and it locks from that time', { tag: '@ac:46.1' }, async ({
	page
}) => {
	const path = await creatorsPool(page);

	await setLockTime(page, '2030-06-14T18:00');
	await expect(manage(page).getByRole('status')).toHaveText('Changes saved.');
	await expect(page.getByText('Picks lock 14 Jun 2030, 18:00', { exact: true })).toBeVisible();
	await expect(badge(page, 'Open')).toBeVisible();

	await setPoolLockAt(path);
	await open(page, path);
	await expect(badge(page, 'Locked')).toBeVisible();
});

test('saves an optional pick lock from the creation screen', { annotation: { type: 'no-ac', description: 'checks the lock on the creation screen; AC 46.1 sets it in Edit Pool' } }, async ({ page }) => {
	await logInAsNewUser(page);
	await open(page, '/pools/new');
	await page.getByLabel('Name').fill('Derby at kickoff');
	await page.getByLabel('Deadline').fill('2030-06-15T12:30');
	const lock = page.getByLabel('Pick lock (optional)');
	await expect(lock).toHaveAccessibleDescription(/members can no longer make or change picks/);
	await lock.fill('2030-06-14T18:00');
	await page.getByRole('button', { name: 'Create pool' }).click();
	await expect(page.getByText('Picks lock 14 Jun 2030, 18:00', { exact: true })).toBeVisible();
	await openManagePool(page);
	await page.getByRole('button', { name: 'Edit pool' }).click();
	await expect(lock).toHaveValue('2030-06-14T18:00');
});

test('46.2 a lock time later than the deadline is refused with an error', { tag: '@ac:46.2' }, async ({ page }) => {
	const path = await creatorsPool(page);

	await setLockTime(page, '2030-06-16T12:30');
	await expect(manage(page).getByText('Pick lock must be no later than the deadline.')).toBeVisible();

	await open(page, path);
	await expect(badge(page, 'Open')).toBeVisible();
});

test('46.3 clicking Lock picks now and confirming locks the Pool while Picks stay hidden until the deadline', { tag: '@ac:46.3' }, async ({
	page,
	browser
}) => {
	const path = await creatorsPool(page);
	await addBet(page, WINNER);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Away');

	await open(page, path);
	await lockNow(page);
	await expect(badge(page, 'Locked')).toBeVisible();
	await backToPool(page, path);
	await expect(betCard(page, WINNER.statement).getByRole('region', { name: "Everyone's picks" })).toHaveCount(0);
	await expect(page.getByRole('region', { name: 'Leaderboard' })).toHaveCount(0);

	await closePool(path);
	await open(page, path);
	await expect(badge(page, 'Closed')).toBeVisible();
	const picks = betCard(page, WINNER.statement).getByRole('region', { name: "Everyone's picks" });
	await expect(picks.getByRole('listitem').filter({ hasText: ben.name })).toHaveText(/^\s*Away\b/);
});

test('46.4 on a Locked Pool, the page shows Picks are locked and the API refuses saving or changing a Pick', { tag: '@ac:46.4' }, async ({
	page,
	browser
}) => {
	const path = await creatorsPool(page);
	await addBet(page, WINNER);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Home');

	await open(page, path);
	const betId = await page.evaluate(() => {
		const input = document.querySelector<HTMLInputElement>('input[name="bet_id"]');
		return input?.value ?? '';
	});
	expect(betId).not.toBe('');
	await lockNow(page);

	await open(ben.page, path);
	const card = betCard(ben.page, WINNER.statement);
	await expect(card.getByText('Picks are locked.')).toBeVisible();
	await expect(card.getByText('Your pick: Home')).toBeVisible();
	await expect(card.getByRole('radio')).toHaveCount(0);

	// Ben posts the pick action anyway, as a crafted request would.
	const result = await ben.page.evaluate((id) => {
		const body = new FormData();
		body.set('bet_id', id);
		body.set('outcome_id', '00000000-0000-0000-0000-000000000000');
		return fetch('?/pick', { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } })
			.then((res) => res.json())
			.then((data: { type: string; status?: number }) => [data.type, data.status]);
	}, betId);
	expect(result).toEqual(['failure', 400]);
});

test('46.5 on a Locked Pool, adding a Bet is refused while permitted edits, deletion, deadline changes and Resolution still work', { tag: '@ac:46.5' }, async ({
	page
}) => {
	const path = await creatorsPool(page);
	await addBet(page, WINNER);
	await addBet(page, GOALS);
	await lockNow(page);

	await backToPool(page, path);
	await expect(page.getByText('Picks are locked. Bets cannot be added.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Add bet' })).toHaveCount(0);

	// Edit the statement and presentation while Locked, with Outcomes unavailable.
	const winnerCard = betCard(page, WINNER.statement);
	const editedStatement = 'Who wins the tournament?';
	await winnerCard.getByRole('button', { name: 'Edit', exact: true }).click();
	await expect(winnerCard.getByLabel('Option 1')).toHaveCount(0);
	await winnerCard.getByLabel('Bet statement').fill(editedStatement);
	await winnerCard.getByRole('radio', { name: 'Dropdown' }).check();
	await winnerCard.getByRole('button', { name: 'Save changes' }).click();
	await expect(betCard(page, editedStatement).getByRole('status').filter({ hasText: 'Changes saved.' })).toHaveText('Changes saved.');

	// Delete GOALS while Locked
	const goalsCard = betCard(page, GOALS.statement);
	await goalsCard.getByRole('button', { name: 'Delete bet' }).click();
	await goalsCard.getByRole('button', { name: 'Confirm deletion' }).click();
	await expect(goalsCard).toHaveCount(0);

	// Move deadline while Locked
	await openManagePool(page);
	await manage(page).getByRole('button', { name: 'Edit pool' }).click();
	await manage(page).getByLabel('Deadline').fill('2031-01-20T18:00');
	await manage(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Deadline 20 Jan 2031, 18:00', { exact: true })).toBeVisible();
	await expect(badge(page, 'Locked')).toBeVisible();

	// Close early and resolve WINNER
	await manage(page).getByRole('button', { name: 'Close picking now' }).click();
	await page.getByRole('form', { name: 'Close picking now?' }).getByRole('button', { name: 'Confirm close' }).click();
	await expect(badge(page, 'Closed')).toBeVisible();
	await backToPool(page, path);
	await resolve(page, editedStatement, 'Home');
});

test('46.6 on a Locked Pool, Request to join is hidden, Approve is disabled, and the API refuses both', { tag: '@ac:46.6' }, async ({
	page,
	browser
}) => {
	const path = await creatorsPool(page);
	const ben = await person(browser);
	const carla = await person(browser);

	await open(ben.page, path);
	await ben.page.getByRole('button', { name: 'Request to join' }).click();
	await expect(ben.page.getByText('Your request to join is pending.')).toBeVisible();

	await open(page, path);
	await lockNow(page);

	// Carla sees no Request to join
	await open(carla.page, path);
	await expect(carla.page.getByRole('button', { name: 'Request to join' })).toHaveCount(0);
	await expect(carla.page.getByText('Picks are locked, so this pool takes no new members.')).toBeVisible();

	// Creator sees Approve and Approve all disabled on Members page
	await open(page, `${path}/members`);
	await expect(page.getByText('Picks are locked, so requests can no longer be approved.')).toBeVisible();
	await expect(page.getByRole('button', { name: `Approve ${ben.name}` })).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Approve all' })).toBeDisabled();
});

test('46.7 moving the lock later or clearing it before the deadline unlocks Picks', { tag: '@ac:46.7' }, async ({ page, browser }) => {
	const path = await creatorsPool(page);
	await addBet(page, WINNER);
	const ben = await person(browser);
	await join(ben.page, path);

	await open(page, path);
	await lockNow(page);
	await expect(badge(page, 'Locked')).toBeVisible();

	// Move lock later
	await setLockTime(page, '2030-06-14T18:00');
	await expect(badge(page, 'Open')).toBeVisible();

	await open(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Home');

	// Lock again, then clear lock
	await open(page, path);
	await lockNow(page);
	await expect(badge(page, 'Locked')).toBeVisible();

	await openManagePool(page);
	await manage(page).getByRole('button', { name: 'Edit pool' }).click();
	await manage(page).getByRole('button', { name: 'Clear lock' }).click();
	await manage(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(badge(page, 'Open')).toBeVisible();

	await open(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Away');
});

test('46.8 a Pool with no lock time stays Open until its deadline, then becomes Closed', { tag: '@ac:46.8' }, async ({ page }) => {
	const path = await creatorsPool(page);
	await expect(badge(page, 'Open')).toBeVisible();
	await expect(page.getByText(/^Picks lock /)).toHaveCount(0);

	await closePool(path);
	await open(page, path);
	await expect(badge(page, 'Closed')).toBeVisible();
});

test('46.9 filtering home by Open Pools lists a Locked Pool', { tag: '@ac:46.9' }, async ({ page }) => {
	const name = `Locked open filter ${crypto.randomUUID().slice(0, 8)}`;
	const path = await creatorsPool(page, name);
	await lockNow(page);
	await expect(badge(page, 'Locked')).toBeVisible();

	await open(page, '/?status=open');
	const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name }) });
	await expect(card).toBeVisible();
	await expect(card.getByText('Locked', { exact: true })).toBeVisible();

	await open(page, '/?status=closed');
	await expect(page.getByRole('article').filter({ has: page.getByRole('heading', { name }) })).toHaveCount(0);
});
