import { expect, test, type Browser, type Page } from '@playwright/test';
import { logIn, signUp, waitForHydration } from './account.ts';
import { addBet, addTextBet, answerText, backToPool, betCard, closePool, createPool, GOALS, join, openManagePool, pick, pinJoinRequestTime, resolve, resolveText, SCORER, setBetTimes, WINNER } from './pool.ts';
import { logInAsNewUser } from './seed.ts';

// Fixed names, fixed deadlines, a frozen browser clock and one zone: two runs of the same code
// give identical images. Server-generated timestamps rendered in the UI (such as Join requests'
// `created_at`) must be pinned via `db` too, because `page.clock` does not freeze Postgres `now()`.
// run.sh gives each run an empty database, so the fixed emails are free.
test.use({ timezoneId: 'UTC', locale: 'en-US' });
test.beforeEach(async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-06-01T12:00:00Z'));
});

const ANA = { email: 'ana@example.test', name: 'Ana Silva' };
const BEN = { email: 'ben@example.test', name: 'Ben Costa' };
const CLEO = { email: 'cleo@example.test', name: 'Cleo Dias' };

/** Signs up `account` in a browser of its own and picks on the Pool at `path`. */
async function pickAs(
	browser: Browser,
	account: typeof ANA,
	path: string,
	winner: string,
	goals: string,
	scorer: string
): Promise<void> {
	const context = await browser.newContext();
	const page = await context.newPage();
	await logInAsNewUser(page, account);
	await join(page, path);
	await pick(page, winner, goals);
	await answerText(page, SCORER, scorer);
	await context.close();
}

/** Logs `account` in, in a browser of its own, and asks to join the Pool at `path` (US35). */
async function askAs(
	browser: Browser,
	account: typeof ANA,
	path: string,
	requestedAt = '2026-06-01T11:30:00Z'
): Promise<void> {
	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto('/login');
	await logIn(page, account.email);
	await page.waitForURL('/');
	await page.goto(path);
	await waitForHydration(page);
	// Skipped against the base app, which has no Join requests yet.
	const ask = page.getByRole('button', { name: 'Request to join' });
	if (await ask.count()) {
		await ask.click();
		await expect(page.getByText('Your request to join is pending.')).toBeVisible();
		await pinJoinRequestTime(path, account.name, requestedAt);
	}
	await context.close();
}

async function screen(page: Page, path: string, name: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
	await expect.soft(page).toHaveScreenshot(name, { fullPage: true });
}

/** Captures the dedicated management screen and its controls, or the inline panel on the base app. */
async function captureManagePool(page: Page, path: string, state: 'open' | 'closed'): Promise<void> {
	const manageLink = page.getByRole('link', { name: 'Manage pool', exact: true });
	const dedicated = (await manageLink.count()) > 0;
	const region = dedicated ? await openManagePool(page) : page.getByRole('region', { name: 'Manage pool' });
	if (dedicated) await expect.soft(page).toHaveScreenshot(`manage-pool-${state}.png`, { fullPage: true });

	const edit = region.getByRole('button', { name: 'Edit pool' });
	if (await edit.count()) {
		await edit.click();
		await expect.soft(region).toHaveScreenshot(`edit-pool-${state}.png`);
		if (dedicated) await region.getByRole('form', { name: 'Edit pool details' }).getByRole('button', { name: 'Cancel' }).click();
	}

	if (state === 'open') {
		const lock = region.getByRole('button', { name: 'Lock picks now' });
		if (await lock.count()) {
			await lock.click();
			const confirmation = region.getByRole('form', { name: 'Lock picks now?' });
			if (dedicated) await expect.soft(page).toHaveScreenshot('lock-picks-confirmation.png', { fullPage: true });
			else await expect.soft(confirmation).toHaveScreenshot('lock-picks-confirmation.png');
			await confirmation.getByRole('button', { name: 'Cancel' }).click();
		}
		const close = region.getByRole('button', { name: 'Close picking now' });
		if (dedicated && await close.count()) {
			await close.click();
			await expect.soft(page).toHaveScreenshot('close-picking-confirmation.png', { fullPage: true });
			await region.getByRole('form', { name: 'Close picking now?' }).getByRole('button', { name: 'Cancel' }).click();
		}
		const remove = region.getByRole('button', { name: 'Delete pool', exact: true });
		if (await remove.count()) {
			await remove.click();
			const confirmation = region.getByRole('form', { name: 'Confirm pool deletion' });
			await expect.soft(confirmation).toHaveScreenshot('delete-pool-confirmation.png');
			await confirmation.getByRole('button', { name: 'Cancel' }).click();
		}
	}
	if (dedicated) await backToPool(page, path);
}

/** Expands the Creator's folded Edit Bet form on a Bet card and captures it (US50). */
async function captureEditBet(page: Page, statement: string, name: string): Promise<void> {
	const card = betCard(page, statement);
	const button = card.getByRole('button', { name: 'Edit' });
	if (await button.count()) {
		await button.click();
		await expect.soft(card).toHaveScreenshot(name);
		await button.click();
	}
}

test('email confirmation states', async ({ page }) => {
	await page.goto('/signup');
	await waitForHydration(page);
	// The screenshot workflow runs these specs against the base app too, before US58.
	const confirmationSignUp = page.locator('form[action="?/signUp"]');
	test.skip((await confirmationSignUp.count()) === 0, 'The base app has no email confirmation flow.');

	const account = await signUp(page, { email: 'unconfirmed@example.test', name: 'Rita Silva' });
	const resend = page.getByRole('button', { name: 'Resend email' });
	await expect(resend).toBeVisible();
	await expect.soft(page).toHaveScreenshot('signup-check-inbox.png', { fullPage: true });

	await page.goto('/login');
	await logIn(page, account.email);
	await expect(page.getByText('Confirm your email first.')).toBeVisible();
	await expect(resend).toBeVisible();
	await expect.soft(page).toHaveScreenshot('login-confirm-email-first.png', { fullPage: true });
});

test('every screen', async ({ page, browser }) => {
	test.slow(); // three logins and two Pools through the UI
	await screen(page, '/signup', 'signup.png');
	await screen(page, '/forgot-password', 'forgot-password.png');
	await screen(page, '/reset-password', 'reset-password.png');
	await screen(page, '/auth/confirm?type=recovery', 'auth-confirm-expired.png');
	await screen(page, '/no-user', 'no-user.png');
	await logInAsNewUser(page, ANA);
	await screen(page, '/account', 'account.png');
	await screen(page, '/pools/new', 'new-pool.png');

	// Skipped against the base app, which has no scheduled reveal.
	const visibility = page.getByLabel('Pick visibility');
	if (await visibility.count()) {
		await page.getByLabel('Deadline').fill('2030-06-15T12:30');
		await visibility.selectOption('at_reveal_time');
		await page.getByLabel('Reveal time').fill('2030-06-15T12:00');
		const warning = page.getByText('Choose Always to show picks while a Bet is open.', { exact: false });
		await expect(warning).toBeVisible();
		await expect.soft(page).toHaveScreenshot('reveal-before-deadline.png', { fullPage: true });
	}

	const open = await createPool(page, 'Weekend derby', 'Saturday’s derby, before kick-off.');
	await addBet(page, WINNER);
	await addBet(page, GOALS);
	await addTextBet(page, SCORER);
	await pick(page, 'Home', '2–3');
	await answerText(page, SCORER, 'Silva');

	// After resolving: Ana 3–0, Ben 1–2, Cleo 0–3 (2–0, 1–1, 0–2 on base), so no tie leaves the order to chance.
	const closed = await createPool(page, 'Cup final', 'Last season’s final.');
	await addBet(page, WINNER);
	await addBet(page, GOALS);
	await addTextBet(page, SCORER);
	await pick(page, 'Home', '2–3');
	await answerText(page, SCORER, 'Silva');
	await pickAs(browser, BEN, closed, 'Home', '0–1', 'Costa');
	await pickAs(browser, CLEO, closed, 'Away', '4 or more', 'Dias');
	await closePool(closed); // a deadline cannot be set in the past through the UI
	await page.goto(closed);
	await waitForHydration(page);
	const closedWinnerCard = betCard(page, WINNER.statement);
	await closedWinnerCard.getByLabel('Winning outcome').selectOption({ label: 'Home' });
	await closedWinnerCard.getByRole('button', { name: 'Resolve bet' }).click();
	// Guarded so the base capture (before US53) still passes without the confirm step.
	const confirmResolve = closedWinnerCard.getByRole('region', { name: 'Confirm resolution' });
	if (await confirmResolve.count()) {
		await expect.soft(closedWinnerCard).toHaveScreenshot('resolve-confirm.png');
		await confirmResolve.getByRole('button', { name: 'Yes' }).click();
	}
	await expect(closedWinnerCard.getByText('Resolved — winning outcome: Home')).toBeVisible();
	await closedWinnerCard.evaluate((card) => card.scrollIntoView({ block: 'center' }));
	await expect.soft(closedWinnerCard).toHaveScreenshot('resolved-bet.png');
	await resolve(page, GOALS.statement, '2–3');
	await expect.soft(betCard(page, SCORER)).toHaveScreenshot('resolve-text.png');
	// Skipped against the base app, which cannot resolve free-text Bets yet.
	if (await betCard(page, SCORER).getByRole('button', { name: 'Confirm resolution' }).count()) {
		await resolveText(page, SCORER, {
			[ANA.name]: 'correct',
			[BEN.name]: 'incorrect',
			[CLEO.name]: 'incorrect'
		});
	}

	await askAs(browser, BEN, open);
	await screen(page, '/', 'pools.png');
	// Skipped against the base app, which has no Creator type-ahead yet (US41).
	const createdBy = page.getByRole('combobox', { name: 'Created by' });
	if (await createdBy.count()) {
		await createdBy.click();
		await page.getByRole('searchbox', { name: 'Filter Users' }).fill('An');
		await expect(page.getByRole('checkbox', { name: ANA.name, exact: true }).first()).toBeVisible();
		await expect.soft(page.getByRole('region', { name: 'Pools list' })).toHaveScreenshot('created-by-suggestions.png');
		await page.getByRole('checkbox', { name: ANA.name, exact: true }).first().click();
		await expect(page).toHaveURL(/creator=/);
		await expect(createdBy).toHaveText(ANA.name);
		await createdBy.click();
		await expect(page.getByRole('checkbox', { name: ANA.name, exact: true }).first()).toBeChecked();
		await expect.soft(page.getByRole('region', { name: 'Pools list' })).toHaveScreenshot('created-by-selected.png');
	}
	// Skipped against the base app, which has no Member type-ahead yet (US42).
	const member = page.getByRole('combobox', { name: 'Member' });
	if (await member.count()) {
		const clearCreator = page.getByRole('button', { name: 'Clear Created by filter' });
		if (await clearCreator.count()) await clearCreator.click();
		await member.click();
		const memberDialog = page.getByRole('dialog', { name: 'Member options' });
		await memberDialog.getByRole('searchbox').fill('An');
		await expect(memberDialog.getByRole('checkbox', { name: ANA.name, exact: true }).first()).toBeVisible();
		await expect.soft(page.getByRole('region', { name: 'Pools list' })).toHaveScreenshot('member-suggestions.png');
		await memberDialog.getByRole('checkbox', { name: ANA.name, exact: true }).first().click();
		await expect(page).toHaveURL(/member=/);
		await expect(member).toHaveText(ANA.name);
		await member.click();
		await expect(page.getByRole('checkbox', { name: ANA.name, exact: true }).first()).toBeChecked();
		await expect.soft(page.getByRole('region', { name: 'Pools list' })).toHaveScreenshot('member-selected.png');
	}
	await screen(page, open, 'pool-open.png');
	await captureEditBet(page, WINNER.statement, 'edit-bet-open.png');
	await captureManagePool(page, open, 'open');
	// Skipped against the base app, which cannot delete Bets yet.
	const winnerCard = betCard(page, WINNER.statement);
	const deleteBet = winnerCard.getByRole('button', { name: 'Delete bet' });
	if (await deleteBet.count()) {
		await deleteBet.click();
		const confirmation = winnerCard.getByRole('form', { name: 'Confirm bet deletion' });
		await expect.soft(confirmation).toHaveScreenshot('delete-bet-confirmation.png');
		await confirmation.getByRole('button', { name: 'Cancel' }).click();
	}
	// Skipped against the base app, which has no Members page yet.
	const manage = page.getByRole('link', { name: /^(Manage members|Members)/ });
	if (await manage.count()) {
		await manage.click();
		await page.waitForURL(`${open}/members`);
		await expect.soft(page).toHaveScreenshot('members.png', { fullPage: true });
	}
	await screen(page, closed, 'pool-closed.png');
	await captureManagePool(page, closed, 'closed');
	await expect.soft(page.getByRole('region', { name: 'Leaderboard' })).toHaveScreenshot('leaderboard.png');
	// Skipped against the base app, which has no combined-record page yet.
	const anaRecord = page
		.getByRole('region', { name: 'Leaderboard' })
		.getByRole('link', { name: ANA.name, exact: true });
	if (await anaRecord.count()) {
		await anaRecord.click();
		await page.waitForURL(/\/record\//);
		await expect.soft(page).toHaveScreenshot('record.png', { fullPage: true });
	}

	await createPool(page, 'Friends’ derby', 'A pool shared by link.', { listed: false });
	const invite = page.getByRole('region', { name: 'Pool created' });
	if (await invite.count()) {
		await expect.soft(invite).toHaveScreenshot('unlisted-pool-invite.png');
	}

	// US48: the Reveal now confirm step on a closed, unrevealed Pool. Skipped against the base app.
	const hidden = await createPool(page, 'Hidden results', 'Revealed early by the Creator.', {
		pickVisibility: 'at_reveal_time',
		revealAt: '2030-06-15T13:30'
	});
	await addBet(page, WINNER);
	await closePool(hidden);
	await page.goto(hidden);
	await waitForHydration(page);
	const hiddenManage = await openManagePool(page);
	const revealButton = hiddenManage.getByRole('button', { name: 'Reveal now' });
	if (await revealButton.count()) {
		await revealButton.click();
		await expect.soft(page).toHaveScreenshot('reveal-now-confirmation.png', { fullPage: true });
		await hiddenManage.getByRole('form', { name: 'Reveal now?' }).getByRole('button', { name: 'Cancel' }).click();
	}

	// US56: Withdraw on the saved Pick. Skipped against the base app, which has no Withdraw.
	await page.goto(open);
	await waitForHydration(page);
	const withdraw = winnerCard.getByRole('button', { name: 'Withdraw', exact: true });
	if (await withdraw.count()) {
		await expect.soft(winnerCard).toHaveScreenshot('pick-withdraw-available.png');
		await withdraw.click();
		await expect(winnerCard.getByRole('status')).toHaveText('Pick withdrawn.');
		await expect.soft(winnerCard).toHaveScreenshot('pick-withdrawn.png');
	}

	// US47: a Bet's own times on the Bet form, and a locked and a closed Bet card. Skipped against the base app.
	const matchday = await createPool(page, 'Matchday', 'Matches on different days.');
	const betLock = page.getByLabel('Bet pick lock (optional)');
	if (await betLock.count()) {
		await betLock.fill('2030-06-14T18:00');
		await page.getByLabel('Bet deadline (optional)').fill('2030-06-14T20:00');
		// The whole page: the form is taller than the viewport, and an element capture puts the sticky header over it.
		await page.getByLabel('Bet deadline (optional)').blur();
		await page.evaluate(() => window.scrollTo(0, 0));
		await expect.soft(page).toHaveScreenshot('bet-form-times.png', { fullPage: true });
		await addBet(page, WINNER);
		await addBet(page, GOALS);
		await addTextBet(page, SCORER);
		// Past times go through the database: the server judges them by its real clock.
		await setBetTimes(matchday, GOALS.statement, { lock_at: '2026-05-31T12:00:00Z', deadline: '2030-06-14T20:00:00Z' });
		await setBetTimes(matchday, SCORER, { lock_at: null, deadline: '2026-05-31T12:00:00Z' });
		await page.goto(matchday);
		await waitForHydration(page);
		await expect.soft(betCard(page, GOALS.statement)).toHaveScreenshot('bet-locked.png');
		await expect.soft(betCard(page, SCORER)).toHaveScreenshot('bet-closed.png');
		await expect.soft(page).toHaveScreenshot('pool-bet-times.png', { fullPage: true });
		// AC 47.6: the confirm step of a per-Bet "now" button. Skipped against an app without them.
		const winner = betCard(page, WINNER.statement);
		const lockBet = winner.getByRole('button', { name: 'Lock picks now' });
		if (await lockBet.count()) {
			await lockBet.click();
			await expect.soft(winner).toHaveScreenshot('bet-lock-now-confirmation.png');
			await winner.getByRole('form', { name: 'Lock picks on this bet now?' }).getByRole('button', { name: 'Cancel' }).click();
		}
	}
});
