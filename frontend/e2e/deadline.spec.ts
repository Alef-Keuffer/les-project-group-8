import { expect, test } from './ac-tags.ts';
import type { Browser, Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import { addBet, betCard, closePool, createPool, join, openManagePool, pickOutcome, WINNER } from './pool.ts';
import { logInAsNewUser } from './seed.ts';

// US45: Change the deadline and close picking early (ADR 0009).

// In a non-UTC zone (UTC+5:30), a moved deadline shows the local time typed only if it was sent as UTC correctly.
test.use({ timezoneId: 'Asia/Kolkata' });

const CREATED_DEADLINE = 'Deadline 15 Jun 2030, 12:30'; // createPool's 2030-06-15T12:30 local
const CLOSED_FOR_GOOD = 'This pool is closed, and a closed pool never reopens.';

async function person(browser: Browser): Promise<{ page: Page; name: string; email: string }> {
	const page = await (await browser.newContext()).newPage();
	return { page, ...(await logInAsNewUser(page)) };
}

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

/** Logs the Creator in on `page` and leaves it on their new listed Pool, open until 2030. */
async function creatorsPool(page: Page): Promise<string> {
	await logInAsNewUser(page);
	return createPool(page, `Derby ${crypto.randomUUID().slice(0, 8)}`, '');
}

const manage = (page: Page) => page.getByRole('region', { name: 'Manage pool' });
const badge = (page: Page, status: 'Open' | 'Closed') => page.getByText(status, { exact: true });

async function moveDeadline(page: Page, local: string): Promise<void> {
	await openManagePool(page);
	await manage(page).getByRole('button', { name: 'Edit pool' }).click();
	await manage(page).getByLabel('Deadline').fill(local);
	await manage(page).getByRole('button', { name: 'Save changes' }).click();
}

test('45.1 the Creator moves an open Pool’s deadline later or earlier, and it stays open', { tag: '@ac:45.1' }, async ({ page }) => {
	const path = await creatorsPool(page);

	await moveDeadline(page, '2031-01-20T18:00');
	await expect(manage(page).getByRole('status')).toHaveText('Changes saved.');
	await expect(page.getByText('Deadline 20 Jan 2031, 18:00', { exact: true })).toBeVisible();

	await moveDeadline(page, '2029-03-01T09:00');
	await expect(page.getByText('Deadline 01 Mar 2029, 09:00', { exact: true })).toBeVisible();

	await open(page, path);
	await expect(page.getByText('Deadline 01 Mar 2029, 09:00', { exact: true })).toBeVisible();
	await expect(badge(page, 'Open')).toBeVisible();
});

test('45.2 a deadline already past is refused with an error, and the deadline stays', { tag: '@ac:45.2' }, async ({ page }) => {
	const path = await creatorsPool(page);

	await moveDeadline(page, '2020-01-01T12:00');
	await expect(manage(page).getByText('Deadline must be in the future.')).toBeVisible();

	await open(page, path);
	await expect(page.getByText(CREATED_DEADLINE, { exact: true })).toBeVisible();
});

test('45.3 closing picking now makes the deadline now, closes the Pool and makes its Picks public', { tag: '@ac:45.3' }, async ({
	page,
	browser
}) => {
	const path = await creatorsPool(page);
	await addBet(page, WINNER);
	const ben = await person(browser);
	await join(ben.page, path);
	await pickOutcome(ben.page, WINNER.statement, 'Away');

	await open(page, path);
	await openManagePool(page);
	const close = manage(page).getByRole('button', { name: 'Close picking now' });
	await close.click();
	await expect(close).toHaveAttribute('aria-expanded', 'true');
	await page.getByRole('form', { name: 'Close picking now?' }).getByRole('button', { name: 'Confirm close' }).click();
	await expect(badge(page, 'Closed')).toBeVisible();
	const today = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
	await expect(page.getByText(new RegExp(`^Deadline ${today.format(new Date())}, \\d\\d:\\d\\d$`))).toBeVisible();

	await open(ben.page, path);
	const picks = betCard(ben.page, WINNER.statement).getByRole('region', { name: "Everyone's picks" });
	await expect(picks.getByRole('listitem').filter({ hasText: ben.name })).toHaveText(/^\s*Away\b/);
});

test('45.4 cancelling the confirm step changes nothing', { tag: '@ac:45.4' }, async ({ page }) => {
	const path = await creatorsPool(page);

	await openManagePool(page);
	const close = manage(page).getByRole('button', { name: 'Close picking now' });
	await close.click();
	await expect(close).toHaveAttribute('aria-expanded', 'true');
	await page.getByRole('form', { name: 'Close picking now?' }).getByRole('button', { name: 'Cancel' }).click();
	await expect(manage(page).getByRole('button', { name: 'Close picking now' })).toBeVisible();

	await open(page, path);
	await expect(badge(page, 'Open')).toBeVisible();
	await expect(page.getByText(CREATED_DEADLINE, { exact: true })).toBeVisible();
});

test('45.5 a Closed Pool’s deadline can’t change, even from a form opened before it closed', { tag: '@ac:45.5' }, async ({ page }) => {
	const path = await creatorsPool(page);
	await openManagePool(page);
	await manage(page).getByRole('button', { name: 'Edit pool' }).click();
	await closePool(path); // while the form still offers the deadline

	await manage(page).getByLabel('Deadline').fill('2031-01-20T18:00');
	await manage(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(manage(page).getByRole('alert')).toHaveText(CLOSED_FOR_GOOD);
	await expect(manage(page).getByText('A closed pool never reopens.', { exact: true })).toBeVisible();
	await expect(manage(page).getByLabel('Deadline')).toHaveCount(0);
	await expect(manage(page).getByRole('button', { name: 'Close picking now' })).toHaveCount(0);
});

test('45.6 only the Creator sees Manage pool, and the API refuses anyone else', { tag: '@ac:45.6' }, async ({ page, browser }) => {
	const path = await creatorsPool(page);
	const ben = await person(browser);
	await join(ben.page, path);

	await expect(ben.page.getByRole('heading', { name: 'Bets' })).toBeVisible();
	await expect(ben.page.getByRole('link', { name: 'Manage pool' })).toHaveCount(0);
	await open(ben.page, `${path}/manage`);
	await expect(ben.page).toHaveURL(path);
	await expect(manage(ben.page)).toHaveCount(0);
	await expect(ben.page.getByRole('button', { name: 'Edit pool' })).toHaveCount(0);
	await expect(ben.page.getByRole('button', { name: 'Close picking now' })).toHaveCount(0);

	// Ben posts both form actions anyway, as a crafted request would.
	const outcomes = await ben.page.evaluate(() => {
		const post = (action: string, fields: Record<string, string> = {}) => {
			const body = new FormData();
			for (const [key, value] of Object.entries(fields)) body.set(key, value);
			return fetch(`${location.pathname}/manage?/${action}`, { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } })
				.then((response) => response.json())
				.then((result: { type: string; status?: number }) => [result.type, result.status]);
		};
		return Promise.all([
			post('updatePool', { name: 'Hijacked pool', deadline: '2031-01-20T12:30:00.000Z' }),
			post('closePicking')
		]);
	});
	expect(outcomes).toEqual([
		['failure', 403],
		['failure', 403]
	]);

	await open(page, path);
	await expect(badge(page, 'Open')).toBeVisible();
	await expect(page.getByText(CREATED_DEADLINE, { exact: true })).toBeVisible();
});

test('45.7 anyone sees Closed on a Pool past its deadline', { tag: '@ac:45.7' }, async ({ page, browser }) => {
	const path = await creatorsPool(page);
	await closePool(path);

	const visitor = await (await browser.newContext()).newPage();
	await open(visitor, path);
	await expect(badge(visitor, 'Closed')).toBeVisible();
	await open(page, path);
	await expect(badge(page, 'Closed')).toBeVisible();
});
