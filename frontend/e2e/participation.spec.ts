import { expect, test } from './ac-tags.ts';
import type { Browser, Page } from '@playwright/test';
import { logIn, newAccount, signUp, waitForHydration } from './account.ts';
import { addBet, betCard, closePool, createPool, pickOutcome, WINNER } from './pool.ts';

// US35: Request to join and leave a Pool (ADR 0011). 35.11, the backfill, is checked on the
// migration itself: run.sh starts from an empty database.

const membership = (page: Page) => page.getByRole('region', { name: 'Membership' });
const requestsPanel = (page: Page) => page.getByRole('region', { name: 'Join requests' });

/** A User in a browser of their own. */
async function person(browser: Browser): Promise<{ page: Page; name: string; email: string }> {
	const page = await (await browser.newContext()).newPage();
	const account = await signUp(page);
	return { page, ...account };
}

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

/** The Members page, through the people icon on the Pool page; the Creator's shows pending requests. */
async function manage(page: Page, path: string, pending: number): Promise<void> {
	await open(page, path);
	const name = pending ? `Members, ${pending} pending join request${pending === 1 ? '' : 's'}` : 'Members';
	await page.getByRole('link', { name, exact: true }).click();
	await page.waitForURL(`${path}/members`);
	await expect(page.getByRole('heading', { name: 'Members', level: 1 })).toBeVisible();
}

async function ask(page: Page, path: string): Promise<void> {
	await open(page, path);
	await membership(page).getByRole('button', { name: 'Request to join' }).click();
	await expect(membership(page).getByText('Your request to join is pending.')).toBeVisible();
}

/** Ana's open Pool with one radio Bet, and Ben, who is not a Member yet. */
async function anaAndBen(browser: Browser) {
	const ana = await person(browser);
	const path = await createPool(ana.page, `Derby ${crypto.randomUUID().slice(0, 8)}`, '');
	await addBet(ana.page, WINNER);
	const ben = await person(browser);
	return { ana, ben, path };
}

test('35.1, 35.2, 35.10 Ben asks to join, only Ana sees the request on Members, and approving lets him pick', { tag: ['@ac:35.1', '@ac:35.2', '@ac:35.10'] }, async ({ browser }) => {
	const { ana, ben, path } = await anaAndBen(browser);
	await ask(ben.page, path);
	await manage(ben.page, path, 0);
	await expect(requestsPanel(ben.page)).toHaveCount(0);
	await open(ben.page, path);
	await expect(betCard(ben.page, WINNER.statement).getByRole('radio')).toHaveCount(0);

	await manage(ana.page, path, 1);
	await requestsPanel(ana.page).getByRole('button', { name: `Approve ${ben.name}` }).click();
	await expect(requestsPanel(ana.page).getByText('No pending requests.')).toBeVisible();

	await open(ben.page, path);
	await expect(membership(ben.page).getByText('You are a member of this pool.')).toBeVisible();
	await pickOutcome(ben.page, WINNER.statement, 'Away');
});

test('35.1 simultaneous Request to join submissions make one pending request', { tag: '@ac:35.1' }, async ({ browser }) => {
	const { ana, ben, path } = await anaAndBen(browser);
	await open(ben.page, path);
	// Three submissions of the form action at once, as a double-click or two tabs would send them.
	const outcomes = await ben.page.evaluate(() => {
		const submit = () =>
			fetch('?/join', { method: 'POST', body: new FormData(), headers: { 'x-sveltekit-action': 'true' } })
				.then((response) => response.json())
				.then((result: { type: string }) => result.type);
		return Promise.all([submit(), submit(), submit()]);
	});
	expect(outcomes).toEqual(['success', 'success', 'success']);

	await manage(ana.page, path, 1);
	await expect(requestsPanel(ana.page).getByRole('listitem')).toHaveCount(1);
});

test('35.3 Ana rejects Ben, who can ask again', { tag: '@ac:35.3' }, async ({ browser }) => {
	const { ana, ben, path } = await anaAndBen(browser);
	await ask(ben.page, path);
	await manage(ana.page, path, 1);
	await requestsPanel(ana.page).getByRole('button', { name: `Reject ${ben.name}` }).click();
	await expect(requestsPanel(ana.page).getByText('No pending requests.')).toBeVisible();

	await open(ben.page, path);
	await expect(membership(ben.page).getByRole('button', { name: 'Request to join' })).toBeVisible();
	await ask(ben.page, path);
});

test('35.4 Ben cancels his pending request', { tag: '@ac:35.4' }, async ({ browser }) => {
	const { ben, path } = await anaAndBen(browser);
	await ask(ben.page, path);
	await membership(ben.page).getByRole('button', { name: 'Cancel request' }).click();
	await expect(membership(ben.page).getByRole('button', { name: 'Request to join' })).toBeVisible();
});

test('35.5 a non-Member is offered Request to join instead of the pick form', { tag: '@ac:35.5' }, async ({ browser }) => {
	const { ben, path } = await anaAndBen(browser);
	await open(ben.page, path);
	const card = betCard(ben.page, WINNER.statement);
	await expect(card.getByRole('radio')).toHaveCount(0);
	await expect(card.getByText('Join this pool to save your pick.')).toBeVisible();
	await expect(membership(ben.page).getByRole('button', { name: 'Request to join' })).toBeVisible();
});

test('35.6 the Creator is a Member with no Leave button', { tag: '@ac:35.6' }, async ({ browser }) => {
	const { ana, path } = await anaAndBen(browser);
	await open(ana.page, path);
	await expect(membership(ana.page)).toHaveCount(0);
	await expect(ana.page.getByRole('button', { name: 'Leave pool' })).toHaveCount(0);
	await manage(ana.page, path, 0);
	await expect(requestsPanel(ana.page).getByText('No pending requests.')).toBeVisible();
	await open(ana.page, path);
	await pickOutcome(ana.page, WINNER.statement, 'Home');
});

test('35.7 a Member leaves and keeps their pick', { tag: '@ac:35.7' }, async ({ browser }) => {
	const { ana, ben, path } = await anaAndBen(browser);
	await ask(ben.page, path);
	await manage(ana.page, path, 1);
	await requestsPanel(ana.page).getByRole('button', { name: `Approve ${ben.name}` }).click();
	await expect(requestsPanel(ana.page).getByText('No pending requests.')).toBeVisible();
	await open(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Away');

	await membership(ben.page).getByRole('button', { name: 'Leave pool' }).click();
	await expect(membership(ben.page).getByRole('button', { name: 'Request to join' })).toBeVisible();
	await expect(betCard(ben.page, WINNER.statement).getByText('Your pick: Away')).toBeVisible();
});

test('35.8 a logged-out visitor logs in and comes back to ask to join', { tag: '@ac:35.8' }, async ({ browser, page }) => {
	const { path } = await anaAndBen(browser);
	const ben = newAccount();
	await signUp(page, ben);
	await page.getByRole('button', { name: 'Log out' }).click();
	await expect(page.getByRole('banner').getByRole('link', { name: 'Log in' })).toBeVisible();

	await open(page, path);
	await membership(page).getByRole('link', { name: 'Request to join' }).click();
	await logIn(page, ben.email);
	await page.waitForURL(path);
	await membership(page).getByRole('button', { name: 'Request to join' }).click();
	await expect(membership(page).getByText('Your request to join is pending.')).toBeVisible();
});

test('35.9 after the deadline there is no Request to join and Approve is disabled', { tag: '@ac:35.9' }, async ({ browser }) => {
	const { ana, ben, path } = await anaAndBen(browser);
	await ask(ben.page, path);
	await closePool(path);

	const cleo = await person(browser);
	await open(cleo.page, path);
	await expect(cleo.page.getByRole('button', { name: 'Request to join' })).toHaveCount(0);

	await manage(ana.page, path, 1);
	await expect(requestsPanel(ana.page).getByRole('button', { name: `Approve ${ben.name}` })).toBeDisabled();
	await expect(requestsPanel(ana.page).getByRole('button', { name: `Reject ${ben.name}` })).toBeEnabled();
});
