import { expect, test } from './ac-tags.ts';
import type { Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import { addTextBet, answerText, closePool, join, resolveText } from './pool.ts';
import { logInAsNewUser } from './seed.ts';

// Every spec here runs in Asia/Kolkata (non-UTC), so deadline checks verify local time display.
test.use({ timezoneId: 'Asia/Kolkata' });

type NewBet = { statement: string; options: string[]; presentation: 'Radio buttons' | 'Dropdown' };

const RADIO: NewBet = { statement: 'Who wins the derby?', options: ['Home', 'Away', 'Draw'], presentation: 'Radio buttons' };
const DROPDOWN: NewBet = { statement: 'How many goals?', options: ['0–1', '2–3', '4 or more'], presentation: 'Dropdown' };

/** Creates a Pool through the form and returns its detail page's path. */
async function createPool(page: Page, description = ''): Promise<{ path: string; name: string }> {
	const name = `Pool ${crypto.randomUUID().slice(0, 8)}`;
	await page.goto('/pools/new');
	await waitForHydration(page);
	await page.getByLabel('Name').fill(name);
	await page.getByLabel('Description (optional)').fill(description);
	// Listed: these ACs were written when anyone could read every Pool (US37).
	await page.getByLabel('Listed').check();
	await page.getByLabel('Deadline').fill('2030-06-15T12:30');
	await page.getByRole('button', { name: 'Create pool' }).click();
	await page.waitForURL(/\/pools\/[^/?]+\?created/);
	return { path: new URL(page.url()).pathname, name };
}

async function addBet(page: Page, bet: NewBet): Promise<void> {
	await page.getByLabel('Bet statement').fill(bet.statement);
	for (const [i, option] of bet.options.entries()) {
		if (i >= 2) await page.getByRole('button', { name: '+ Add option' }).click();
		await page.getByLabel(`Option ${i + 1}`, { exact: true }).fill(option);
	}
	await page.getByLabel(bet.presentation).check();
	await page.getByRole('button', { name: 'Add bet' }).click();
	await expect(betCard(page, bet.statement)).toBeVisible();
}

const betCard = (page: Page, statement: string) =>
	page.getByRole('article').filter({ has: page.getByRole('heading', { name: statement }) });
const radio = (page: Page, label: string) => betCard(page, RADIO.statement).getByRole('radio', { name: label });
const dropdown = (page: Page) => betCard(page, DROPDOWN.statement).getByRole('combobox', { name: 'Your pick' });

async function expectSavedPick(page: Page, statement: string, label: string): Promise<void> {
	await expect(betCard(page, statement).getByRole('status')).toHaveText(`Saved: ${label}`);
}

test('a new Pool is created empty and its page shows its name, description and deadline', { annotation: { type: 'no-ac', description: 'checks the new Pool\'s page; AC 2.1 is checked against the API' } }, async ({
	page
}) => {
	await logInAsNewUser(page);
	const { name } = await createPool(page, 'Weekend football');

	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
	await expect(page.getByText('Weekend football')).toBeVisible();
	// The browser is in Asia/Kolkata (UTC+05:30, no DST); the deadline displays in the viewer's local time.
	await expect(page.getByText('Deadline 15 Jun 2030, 12:30', { exact: true })).toBeVisible();
	await expect(page.getByText('No bets yet.', { exact: true })).toBeVisible();
});

test('10.2, 11.2 the creator saves Picks on a radio and a dropdown Bet, then changes one after a reload', { tag: ['@ac:10.2', '@ac:11.2'] }, async ({
	page
}) => {
	await logInAsNewUser(page);
	await createPool(page);
	await addBet(page, RADIO);
	await addBet(page, DROPDOWN);

	await radio(page, 'Home').check();
	await expectSavedPick(page, RADIO.statement, 'Home');
	await dropdown(page).selectOption({ label: '2–3' });
	await expectSavedPick(page, DROPDOWN.statement, '2–3');

	await page.reload();
	await waitForHydration(page);
	await expect(radio(page, 'Home')).toBeChecked();
	await expect(dropdown(page).locator('option:checked')).toHaveText('2–3');

	await radio(page, 'Away').check();
	await expectSavedPick(page, RADIO.statement, 'Away');

	await page.reload();
	await expect(radio(page, 'Away')).toBeChecked();
	await expect(dropdown(page).locator('option:checked')).toHaveText('2–3');
});

test('a later choice saves after the in-flight choice, and is the one restored on reload', { annotation: { type: 'no-ac', description: 'guards the order of overlapping Pick saves, which no story has an AC for' } }, async ({ page }) => {
	await logInAsNewUser(page);
	const { path } = await createPool(page);
	await addBet(page, RADIO);
	const firstRequest = Promise.withResolvers<void>();
	await page.route((url) => url.pathname === path && url.searchParams.has('/pick'), async (route) => {
		await firstRequest.promise;
		await route.continue();
	}, { times: 1 });

	const card = betCard(page, RADIO.statement);
	await radio(page, 'Home').check();
	await expect(card.getByRole('status')).toHaveText('Saving pick…');
	await radio(page, 'Draw').check();
	firstRequest.resolve();

	await expectSavedPick(page, RADIO.statement, 'Draw');
	await page.reload();
	await expect(radio(page, 'Draw')).toBeChecked();
	await expectSavedPick(page, RADIO.statement, 'Draw');
});

test('retry saves the same choice after the network request fails', { annotation: { type: 'no-ac', description: 'guards retrying a failed Pick save, which no story has an AC for' } }, async ({ page }) => {
	await logInAsNewUser(page);
	const { path } = await createPool(page);
	await addBet(page, RADIO);
	await page.route((url) => url.pathname === path && url.searchParams.has('/pick'), (route) => route.abort(), { times: 1 });

	const card = betCard(page, RADIO.statement);
	await radio(page, 'Home').check();
	await expect(card.getByRole('alert')).toHaveText('Could not save your pick. Try again.');
	await expect(radio(page, 'Home')).toBeChecked();
	await card.getByRole('button', { name: 'Retry pick' }).click();
	await expectSavedPick(page, RADIO.statement, 'Home');
});

test('16.1, 16.2 before the deadline, another User sees neither the creator\'s Picks nor the authoring controls, and each keeps their own Pick', { tag: ['@ac:16.1', '@ac:16.2'] }, async ({
	page,
	browser
}) => {
	await logInAsNewUser(page);
	const { path } = await createPool(page);
	await addBet(page, RADIO);
	await radio(page, 'Home').check();
	await expectSavedPick(page, RADIO.statement, 'Home');

	const context = await browser.newContext();
	const other = await context.newPage();
	const { name: otherName } = await logInAsNewUser(other);
	await join(other, path);
	await expect(betCard(other, RADIO.statement)).toBeVisible();
	await expect(radio(other, 'Home')).not.toBeChecked();
	await expect(other.getByText('Saved:')).toBeHidden();
	await expect(other.getByRole('heading', { name: 'Add a bet' })).toBeHidden();

	await radio(other, 'Draw').check();
	await expectSavedPick(other, RADIO.statement, 'Draw');
	await other.reload();
	await expect(radio(other, 'Draw')).toBeChecked();
	await expect(other.getByText('Saved: Draw')).toBeVisible();

	await page.reload();
	await expect(radio(page, 'Home')).toBeChecked();
	await expect(page.getByText('Saved: Home')).toBeVisible();
	// The leaderboard lists every User with a Pick; the Bet must not show whose Pick is whose.
	await expect(betCard(page, RADIO.statement).getByText(otherName)).toBeHidden();
	await context.close();
});

test('27.2 a dropdown Bet lists its Outcomes in order in a labelled dropdown with none selected', { tag: '@ac:27.2' }, async ({
	page
}) => {
	await logInAsNewUser(page);
	await createPool(page);
	await addBet(page, DROPDOWN);

	await expect(dropdown(page).locator('option')).toHaveText(['Select an option', ...DROPDOWN.options]);
	await expect(dropdown(page)).toHaveValue('');
});

test('28.1, 28.3, 28.6 the creator adds a free-text Bet, answers it, and changes the answer after a reload', { tag: ['@ac:28.1', '@ac:28.3', '@ac:28.6'] }, async ({
	page
}) => {
	const statement = 'Who scores first?';
	await logInAsNewUser(page);
	await createPool(page);
	await page.getByLabel('Bet statement').fill(statement);
	await page.getByLabel('Free text').check();
	await expect(page.getByLabel('Option 1', { exact: true })).toHaveCount(0);
	await page.getByRole('button', { name: 'Add bet' }).click();

	const card = betCard(page, statement);
	const answer = card.getByRole('textbox', { name: 'Your answer' });
	await expect(answer).toBeVisible();
	await expect(card.getByRole('radio')).toHaveCount(0);

	await answer.fill('  Ana  ');
	await card.getByRole('button', { name: 'Save answer' }).click();
	await expect(card.getByText('Saved: Ana')).toBeVisible();

	await page.reload();
	await expect(answer).toHaveValue('Ana');
	await answer.fill('Bruno');
	await card.getByRole('button', { name: 'Change answer' }).click();
	await expect(card.getByText('Saved: Bruno')).toBeVisible();
});

test('33.1, 33.8 the Decider resolves answered and empty text Bets and readers see the judgements', { tag: ['@ac:33.1', '@ac:33.8'] }, async ({
	page, browser
}) => {
	const statement = 'Who scores the winner?';
	const emptyStatement = 'Who makes the final pass?';
	const ana = await logInAsNewUser(page);
	const { path } = await createPool(page);
	await addTextBet(page, statement);
	await answerText(page, statement, 'Porto');
	await addTextBet(page, emptyStatement);

	const participant = await browser.newPage();
	const bruno = await logInAsNewUser(participant);
	await join(participant, path);
	await answerText(participant, statement, 'Benfica');

	await closePool(path);
	const signedOut = await browser.newPage();
	await signedOut.goto(path);
	const signedOutCard = betCard(signedOut, statement);
	const signedOutAnswers = signedOutCard.getByRole('region', { name: "Everyone's answers" });
	await expect(signedOutAnswers.getByRole('listitem').filter({ hasText: ana.name })).toContainText('Porto');
	await expect(signedOutAnswers.getByRole('listitem').filter({ hasText: bruno.name })).toContainText('Benfica');
	await expect(signedOutAnswers.getByText(/^(Correct|Incorrect)$/)).toHaveCount(0);

	await page.reload();
	await waitForHydration(page);
	await resolveText(page, statement, { Porto: 'correct', Benfica: 'incorrect' });
	await expect(betCard(page, emptyStatement).getByRole('combobox')).toHaveCount(0);
	await resolveText(page, emptyStatement, {});

	await participant.reload();
	const participantCard = betCard(participant, statement);
	await expect(participantCard.getByRole('status')).toHaveText('Resolved');
	await expect(participantCard.getByRole('listitem').filter({ hasText: ana.name })).toContainText('Porto Correct');
	await expect(participantCard.getByRole('listitem').filter({ hasText: bruno.name })).toContainText('Benfica Incorrect');
	const participantEmptyCard = betCard(participant, emptyStatement);
	await expect(participantEmptyCard.getByRole('status')).toHaveText('Resolved');
	await expect(participantEmptyCard.getByText('No answers for this bet.')).toBeVisible();

	await signedOut.reload();
	await expect(signedOutCard.getByRole('status')).toHaveText('Resolved');
	await expect(signedOutAnswers.getByRole('listitem').filter({ hasText: ana.name })).toContainText('Porto Correct');
	await expect(signedOutAnswers.getByRole('listitem').filter({ hasText: bruno.name })).toContainText('Benfica Incorrect');
	const signedOutEmptyCard = betCard(signedOut, emptyStatement);
	await expect(signedOutEmptyCard.getByRole('status')).toHaveText('Resolved');
	await expect(signedOut.getByRole('row').filter({ hasText: ana.name }).locator('th, td')).toHaveText([
		'1', ana.name, '1', '0'
	]);
	await expect(signedOut.getByRole('row').filter({ hasText: bruno.name }).locator('th, td')).toHaveText([
		'2', bruno.name, '0', '1'
	]);
	await participant.close();
	await signedOut.close();
});
