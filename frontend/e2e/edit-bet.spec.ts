import { expect, test } from './ac-tags.ts';
import type { Browser, Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import { addBet, betCard, closePool, createPool, join, pickOutcome, WINNER } from './pool.ts';
import { logInAsNewUser } from './seed.ts';

// US50: Edit a Bet before it closes, by its state, with Creator-only Pick count.

async function person(browser: Browser): Promise<{ page: Page; name: string; email: string }> {
	const page = await (await browser.newContext()).newPage();
	return { page, ...(await logInAsNewUser(page)) };
}

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

/** Signs up the Creator on `page` and leaves it on their new Pool with `WINNER`. */
async function creatorsPoolWithBet(page: Page): Promise<{ path: string; betId: string }> {
	await logInAsNewUser(page);
	const name = `Derby ${crypto.randomUUID().slice(0, 8)}`;
	const path = await createPool(page, name, 'Before kick-off.');
	await addBet(page, WINNER);
	const betId = await betCard(page, WINNER.statement).locator('input[name="bet_id"]').first().inputValue();
	return { path, betId };
}

async function postUpdateBetAction(
	page: Page,
	fields: Record<string, string | string[]>
): Promise<{ type: string; status?: number; data?: string }> {
	return page.evaluate((payload) => {
		const body = new FormData();
		for (const [key, value] of Object.entries(payload)) {
			if (Array.isArray(value)) {
				for (const item of value) body.append(key, item);
			} else {
				body.set(key, value);
			}
		}
		return fetch('?/updateBet', {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		}).then((response) => response.json() as Promise<{ type: string; status?: number; data?: string }>);
	}, fields);
}

test('50.1 the Creator edits every field of an open Bet with no Picks', { tag: '@ac:50.1' }, async ({ page }) => {
	await creatorsPoolWithBet(page);

	const card = betCard(page, WINNER.statement);
	await card.getByRole('button', { name: 'Edit' }).click();
	await card.getByLabel('Bet statement').fill('Who wins in 90 minutes?');
	await card.getByLabel('Option 1', { exact: true }).fill('Home team');
	await card.getByLabel('Option 2', { exact: true }).fill('Away team');
	await card.getByRole('button', { name: 'Remove' }).nth(2).click();
	await card.getByRole('radio', { name: 'Dropdown' }).check();
	await card.getByRole('button', { name: 'Save changes' }).click();

	const updated = betCard(page, 'Who wins in 90 minutes?');
	await expect(updated.getByRole('status').filter({ hasText: 'Changes saved.' })).toHaveText('Changes saved.');
	await expect(updated.getByRole('combobox', { name: 'Your pick' })).toBeVisible();
	await expect(updated.getByRole('option')).toHaveText(['Select an option', 'Home team', 'Away team']);

	// Switching to free text is also allowed while there are no Picks
	await updated.getByRole('button', { name: 'Edit' }).click();
	await updated.getByRole('radio', { name: 'Free text' }).check();
	await updated.getByLabel('Bet statement').fill('Exact final score?');
	await updated.getByRole('button', { name: 'Save changes' }).click();

	const textCard = betCard(page, 'Exact final score?');
	await expect(textCard.getByRole('status').filter({ hasText: 'Changes saved.' })).toHaveText('Changes saved.');
	await expect(textCard.getByRole('textbox', { name: 'Your answer' })).toBeVisible();
});

test('50.2 a Bet with Picks allows editing statement and presentation only and shows Pick count without pickers', { tag: '@ac:50.2' }, async ({
	page,
	browser
}) => {
	const { path } = await creatorsPoolWithBet(page);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Away');

	await open(page, path);
	const card = betCard(page, WINNER.statement);
	await card.getByRole('button', { name: 'Edit' }).click();

	await expect(card.getByText('1 pick so far. Only the statement, presentation and times can change.')).toBeVisible();
	// Never reveals who picked what
	await expect(card.getByText(ben.name)).toHaveCount(0);
	await expect(card.getByRole('radio', { name: 'Multiple choice' })).toHaveCount(0);
	await expect(card.getByRole('radio', { name: 'Free text' })).toHaveCount(0);
	await expect(card.getByLabel('Option 1', { exact: true })).toHaveCount(0);
	await expect(card.getByRole('button', { name: '+ Add option' })).toHaveCount(0);
	await expect(card.getByRole('button', { name: 'Remove' })).toHaveCount(0);

	await card.getByLabel('Bet statement').fill('Who wins the derby?');
	await card.getByRole('radio', { name: 'Dropdown' }).check();
	await card.getByRole('button', { name: 'Save changes' }).click();

	const updated = betCard(page, 'Who wins the derby?');
	await expect(updated.getByRole('status').filter({ hasText: 'Changes saved.' })).toHaveText('Changes saved.');
	await expect(updated.getByRole('combobox', { name: 'Your pick' })).toBeVisible();

	// Ben's Pick is preserved
	await open(ben.page, path);
	await expect(betCard(ben.page, 'Who wins the derby?').getByText('Saved: Away')).toBeVisible();
});

test('50.3 changing Outcomes or answer type on a Bet with Picks is refused with 409', { tag: '@ac:50.3' }, async ({ page, browser }) => {
	const { path, betId } = await creatorsPoolWithBet(page);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Home');

	await open(page, path);
	const optionsConflict = await postUpdateBetAction(page, {
		bet_id: betId,
		statement: WINNER.statement,
		answer_type: 'choice',
		options: ['Changed A', 'Changed B'],
		presentation: 'radio'
	});
	expect(optionsConflict).toMatchObject({ type: 'failure', status: 409 });

	const typeConflict = await postUpdateBetAction(page, {
		bet_id: betId,
		statement: WINNER.statement,
		answer_type: 'text'
	});
	expect(typeConflict).toMatchObject({ type: 'failure', status: 409 });
});

test('50.4 a closed Bet has no Edit control and refuses edits', { tag: '@ac:50.4' }, async ({ page }) => {
	const { path, betId } = await creatorsPoolWithBet(page);
	await closePool(path);
	await open(page, path);

	const card = betCard(page, WINNER.statement);
	await expect(card.getByRole('button', { name: 'Edit' })).toHaveCount(0);

	const refused = await postUpdateBetAction(page, {
		bet_id: betId,
		statement: 'Too late',
		answer_type: 'choice',
		options: ['Home', 'Away'],
		presentation: 'radio'
	});
	expect(refused).toMatchObject({ type: 'failure', status: 409 });
});

test('50.5 a non-Creator sees no Edit control and the API refuses their edit with 403', { tag: '@ac:50.5' }, async ({ page, browser }) => {
	const { path, betId } = await creatorsPoolWithBet(page);
	const ben = await person(browser);
	await join(ben.page, path);

	const card = betCard(ben.page, WINNER.statement);
	await expect(card.getByRole('button', { name: 'Edit' })).toHaveCount(0);

	const forbidden = await postUpdateBetAction(ben.page, {
		bet_id: betId,
		statement: 'Hijacked',
		answer_type: 'choice',
		options: ['Home', 'Away'],
		presentation: 'radio'
	});
	expect(forbidden).toMatchObject({ type: 'failure', status: 403 });
});
