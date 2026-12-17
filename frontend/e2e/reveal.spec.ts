import { expect, test } from './ac-tags.ts';
import type { Browser, Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import {
	addBet,
	backToPool,
	betCard,
	closePool,
	createPool,
	GOALS,
	join,
	openManagePool,
	pickOutcome,
	resolve,
	setRevealAt,
	WINNER
} from './pool.ts';
import { logInAsNewUser, seedPool, seedUser } from './seed.ts';

// US48: Pick visibility and reveal (ADR 0009).
test.use({ timezoneId: 'UTC' });

async function person(browser: Browser): Promise<{ page: Page; name: string; email: string }> {
	const page = await (await browser.newContext()).newPage();
	return { page, ...(await logInAsNewUser(page)) };
}

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

const visibilityText = (page: Page, text: string) => page.getByText(`Picks show ${text}`, { exact: false });

test('48.1 the Creator chooses Pick visibility on create and Edit Pool, and readers see it', { tag: '@ac:48.1' }, async ({
	page,
	browser
}) => {
	await logInAsNewUser(page);
	const path = await createPool(page, `Set reveal ${crypto.randomUUID().slice(0, 8)}`, '', {
		pickVisibility: 'at_reveal_time',
		revealAt: '2030-06-15T13:30'
	});
	await expect(visibilityText(page, 'at the reveal time')).toBeVisible();
	await expect(page.getByText('Reveal 15 Jun 2030, 13:30', { exact: false })).toBeVisible();

	const visitor = await (await browser.newContext()).newPage();
	await open(visitor, path);
	await expect(visibilityText(visitor, 'at the reveal time')).toBeVisible();

	const manage = await openManagePool(page);
	await manage.getByRole('button', { name: 'Edit pool' }).click();
	await expect(manage.getByLabel('Pick visibility')).toHaveValue('at_reveal_time');
	await expect(manage.getByLabel('Reveal time')).toHaveValue('2030-06-15T13:30');
	await manage.getByLabel('Reveal time').fill('2030-06-15T12:00');
	await expect(manage.getByLabel('Reveal time')).toHaveAccessibleDescription(/Choose Always to show picks while a Bet is open/);
	await manage.getByLabel('Pick visibility').selectOption('always');
	await expect(manage.getByText('Choose Always to show picks', { exact: false })).toHaveCount(0);
	await manage.getByRole('button', { name: 'Save changes' }).click();
	await expect(manage.getByRole('status')).toHaveText('Changes saved.');
	await backToPool(page, path);
	await expect(visibilityText(page, 'always')).toBeVisible();
	await open(visitor, path);
	await expect(visibilityText(visitor, 'always')).toBeVisible();
});

test('48.2 with visibility always, a Pick is public at once', { tag: '@ac:48.2' }, async ({ page, browser }) => {
	await logInAsNewUser(page);
	const path = await createPool(page, `Always ${crypto.randomUUID().slice(0, 8)}`, '', {
		pickVisibility: 'always'
	});
	await addBet(page, WINNER);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Away');
	const visitor = await (await browser.newContext()).newPage();
	await open(visitor, path);
	const picks = betCard(visitor, WINNER.statement).getByRole('region', { name: "Everyone's picks" });
	await expect(picks.getByRole('listitem')).toHaveText([new RegExp(`${ben.name}\\s*Away`)]);
});

test('48.3 by default Picks reveal at the Bet’s deadline', { tag: '@ac:48.3' }, async ({ page, browser }) => {
	await logInAsNewUser(page);
	const path = await createPool(page, `Default ${crypto.randomUUID().slice(0, 8)}`, '');
	await expect(visibilityText(page, "at the bet's deadline")).toBeVisible();
	await addBet(page, WINNER);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Away');
	const cleo = await person(browser);

	await open(cleo.page, path);
	await expect(betCard(cleo.page, WINNER.statement).getByRole('region', { name: "Everyone's picks" })).toHaveCount(0);

	// When the Bet's deadline passes, its Picks become public.
	await closePool(path);
	await open(cleo.page, path);
	await expect(
		betCard(cleo.page, WINNER.statement).getByRole('region', { name: "Everyone's picks" }).getByRole('listitem')
	).toHaveText([new RegExp(`${ben.name}\\s*Away`)]);
});

test('48.10 Pools made before the story use at the Bet’s deadline', { tag: '@ac:48.10' }, async ({ page }) => {
	const creator = await seedUser();
	const poolId = await seedPool(creator.id); // no pick_visibility: the database default applies
	await open(page, `/pools/${poolId}`);
	await expect(visibilityText(page, "at the bet's deadline")).toBeVisible();
});

test('48.4, 48.7, 48.8, 48.9 a closed Bet waits for the reveal; the Member sees only their own Pick until then', { tag: ['@ac:48.4', '@ac:48.7', '@ac:48.8', '@ac:48.9'] }, async ({
	page,
	browser
}) => {
	await logInAsNewUser(page);
	const path = await createPool(page, `Hidden ${crypto.randomUUID().slice(0, 8)}`, '', {
		pickVisibility: 'at_reveal_time',
		revealAt: '2030-06-15T13:30'
	});
	await addBet(page, WINNER);
	await addBet(page, GOALS);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Home');
	await pickOutcome(ben.page, GOALS.statement, '0–1');

	await closePool(path);
	await open(page, path);
	// 48.7 The Creator sees a closed, unrevealed Bet's Picks and can resolve it.
	const creatorPicks = betCard(page, WINNER.statement).getByRole('region', { name: "Everyone's picks" });
	await expect(creatorPicks.getByRole('listitem')).toHaveText([new RegExp(`${ben.name}\\s*Home`)]);
	await resolve(page, WINNER.statement, 'Away'); // Ben's Pick is wrong, so a win would show a Record change.

	await open(ben.page, path);
	const card = betCard(ben.page, WINNER.statement);
	// 48.8/48.9 The Member sees their own Pick, flagged as resolved, no result and no Leaderboard count.
	await expect(card.getByText('Your pick: Home')).toBeVisible();
	await expect(card.getByText('Resolved: results at the reveal')).toBeVisible();
	await expect(card.getByText('Resolved — winning outcome')).toHaveCount(0);
	await expect(card.getByRole('region', { name: "Everyone's picks" })).toHaveCount(0);
	await expect(betCard(ben.page, GOALS.statement).getByRole('combobox', { name: 'Your pick' })).toHaveCount(0);
	await expect(betCard(ben.page, GOALS.statement).getByText('Your pick: 0–1')).toBeVisible();
	const leaderboardRow = ben.page
		.getByRole('region', { name: 'Leaderboard' })
		.getByRole('row')
		.filter({ hasText: ben.name });
	await expect(leaderboardRow.getByRole('cell')).toHaveText(['1', '0', '0']);
	await ben.page
		.getByRole('region', { name: 'Leaderboard' })
		.getByRole('link', { name: ben.name, exact: true })
		.click();
	await ben.page.waitForURL(/\/record\//);
	await expect(ben.page.getByText('Wins', { exact: true }).locator('..').locator('dd')).toHaveText('0');
	await expect(ben.page.getByText('Losses', { exact: true }).locator('..').locator('dd')).toHaveText('0');

	// When the reveal time arrives, the Picks and result become public (48.4).
	await setRevealAt(path, '2026-01-01T00:00:00Z');
	await open(ben.page, path);
	const revealedCard = betCard(ben.page, WINNER.statement);
	await expect(revealedCard.getByText('Resolved — winning outcome: Away')).toBeVisible();
	await expect(revealedCard.getByRole('heading', { name: "Everyone's picks" })).toBeVisible();
	await revealedCard.getByText('Other outcomes', { exact: true }).click();
	await expect(revealedCard.getByRole('link', { name: ben.name, exact: true })).toBeVisible();
	await expect(leaderboardRow.getByRole('cell')).toHaveText(['1', '0', '1']);
});

test('48.5 the Creator reveals now through a confirm step, and every closed Bet reveals at once', { tag: '@ac:48.5' }, async ({
	page,
	browser
}) => {
	await logInAsNewUser(page);
	const path = await createPool(page, `Reveal now ${crypto.randomUUID().slice(0, 8)}`, '', {
		pickVisibility: 'at_reveal_time',
		revealAt: '2030-06-15T13:30'
	});
	await addBet(page, WINNER);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Away');
	await closePool(path);
	await open(page, path);

	let manage = await openManagePool(page);
	await manage.getByRole('button', { name: 'Reveal now' }).click();
	const confirm = manage.getByRole('form', { name: 'Reveal now?' });
	await expect(confirm).toBeVisible();
	await confirm.getByRole('button', { name: 'Cancel' }).click();
	await expect(confirm).toHaveCount(0);
	await open(ben.page, path);
	await expect(betCard(ben.page, WINNER.statement).getByRole('region', { name: "Everyone's picks" })).toHaveCount(0);

	await open(page, path);
	manage = await openManagePool(page);
	await manage.getByRole('button', { name: 'Reveal now' }).click();
	await manage.getByRole('form', { name: 'Reveal now?' }).getByRole('button', { name: 'Confirm reveal' }).click();
	await expect(manage.getByRole('button', { name: 'Reveal now' })).toHaveCount(0);
	// Editing another field after Reveal now keeps its exact reveal time.
	await manage.getByRole('button', { name: 'Edit pool' }).click();
	await manage.getByLabel('Name').fill('Cup final renamed');
	await manage.getByRole('button', { name: 'Save changes' }).click();
	await expect(manage.getByRole('status')).toHaveText('Changes saved.');
	await backToPool(page, path);
	await expect(page.getByRole('heading', { name: 'Cup final renamed', level: 1 })).toBeVisible();

	await open(ben.page, path);
	await expect(
		betCard(ben.page, WINNER.statement).getByRole('region', { name: "Everyone's picks" }).getByRole('listitem')
	).toHaveText([new RegExp(`${ben.name}\\s*Away`)]);
});

test('48.6 a revealed Bet never hides again when Pick visibility changes', { tag: '@ac:48.6' }, async ({ page, browser }) => {
	await logInAsNewUser(page);
	const path = await createPool(page, `Never hides ${crypto.randomUUID().slice(0, 8)}`, '');
	await addBet(page, WINNER);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Away');
	await closePool(path);
	await open(ben.page, path);
	await expect(
		betCard(ben.page, WINNER.statement).getByRole('region', { name: "Everyone's picks" })
	).toBeVisible();

	await open(page, path);
	let manage = await openManagePool(page);
	await manage.getByRole('button', { name: 'Edit pool' }).click();
	await manage.getByLabel('Pick visibility').selectOption('at_reveal_time');
	await manage.getByLabel('Reveal time').fill('2030-06-15T13:30');
	await manage.getByRole('button', { name: 'Save changes' }).click();
	await expect(manage.getByRole('alert')).toHaveText('A revealed bet can never be hidden again.');

	// The change that would hide it was refused; the revealed Bet is still public.
	await open(ben.page, path);
	await expect(
		betCard(ben.page, WINNER.statement).getByRole('region', { name: "Everyone's picks" })
	).toBeVisible();

	// A change that keeps it revealed is saved.
	await open(page, path);
	manage = await openManagePool(page);
	await manage.getByRole('button', { name: 'Edit pool' }).click();
	await manage.getByLabel('Pick visibility').selectOption('always');
	await manage.getByRole('button', { name: 'Save changes' }).click();
	await expect(manage.getByRole('status')).toHaveText('Changes saved.');
	await backToPool(page, path);
	await expect(visibilityText(page, 'always')).toBeVisible();
});
