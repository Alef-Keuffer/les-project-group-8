import { expect, type Locator, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { waitForHydration } from './account.ts';

// Pools, Bets, Picks and results through the UI, for the showcase and story specs.

// playwright.config.ts refuses a non-local SUPABASE_URL (ADR 0005).
declare const process: { env: Record<string, string | undefined> }; // no @types/node here
const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_KEY!, {
	auth: { persistSession: false }
});

export type NewBet = { statement: string; options: string[]; presentation: 'Radio buttons' | 'Dropdown' };
export const WINNER: NewBet = { statement: 'Who wins the final?', options: ['Home', 'Away', 'Draw'], presentation: 'Radio buttons' };
export const GOALS: NewBet = { statement: 'How many goals?', options: ['0–1', '2–3', '4 or more'], presentation: 'Dropdown' };
export const SCORER = 'Who scores first?';

/**
 * Creates a Pool through the form and returns its detail page's path. Listed unless asked, as every
 * Pool was before US37; against an app without the box (the screenshot base) it is skipped.
 */
export async function createPool(
	page: Page,
	name: string,
	description: string,
	{
		listed = true,
		pickVisibility,
		revealAt
	}: { listed?: boolean; pickVisibility?: string; revealAt?: string } = {}
): Promise<string> {
	await page.goto('/pools/new');
	await waitForHydration(page);
	await page.getByLabel('Name').fill(name);
	await page.getByLabel('Description (optional)').fill(description);
	const listedBox = page.getByLabel('Listed');
	if (await listedBox.count()) await listedBox.setChecked(listed);
	// shortcut: the server judges deadlines by its real clock, so the open Pool closes in 2030; move it on before then.
	await page.getByLabel('Deadline').fill('2030-06-15T12:30');
	const visibility = page.getByLabel('Pick visibility');
	if (pickVisibility && (await visibility.count())) await visibility.selectOption(pickVisibility);
	const revealInput = page.getByLabel('Reveal time');
	if (revealAt && (await revealInput.count())) await revealInput.fill(revealAt);
	await page.getByRole('button', { name: 'Create pool' }).click();
	await page.waitForURL(/\/pools\/[^/?]+\?created/);
	return new URL(page.url()).pathname;
}

/** Follows the Creator's management link, or stays on the management screen if it's already open. */
export async function openManagePool(page: Page): Promise<Locator> {
	if (!new URL(page.url()).pathname.endsWith('/manage')) {
		await page.getByRole('link', { name: 'Manage pool', exact: true }).click();
		await page.waitForURL(/\/manage$/);
		await waitForHydration(page);
	}
	return page.getByRole('region', { name: 'Manage pool' });
}

export async function backToPool(page: Page, path: string): Promise<void> {
	await page.getByRole('link', { name: 'Back to pool' }).click();
	await page.waitForURL(path);
	await waitForHydration(page);
}

export async function addBet(page: Page, bet: NewBet): Promise<void> {
	await page.getByLabel('Bet statement').fill(bet.statement);
	for (const [i, option] of bet.options.entries()) {
		if (i >= 2) await page.getByRole('button', { name: '+ Add option' }).click();
		await page.getByLabel(`Option ${i + 1}`, { exact: true }).fill(option);
	}
	await page.getByLabel(bet.presentation).check();
	await page.getByRole('button', { name: 'Add bet' }).click();
	await expect(betCard(page, bet.statement)).toBeVisible();
}

export const betCard = (page: Page, statement: string) =>
	page.getByRole('article').filter({ has: page.getByRole('heading', { name: statement }) });

/** Saves `label` as the Pick on the Bet with `statement`, on the Pool page the browser is on. */
export async function pickOutcome(page: Page, statement: string, label: string): Promise<void> {
	const card = betCard(page, statement);
	const dropdown = card.getByRole('combobox', { name: 'Your pick' });
	if (await dropdown.count()) await dropdown.selectOption({ label });
	else await card.getByRole('radio', { name: label }).check();
	// The screenshot base may still require an explicit submit.
	const submit = card.getByRole('button', { name: /^(Save|Change) pick$/ });
	if (await submit.count()) await submit.click();
	await expect(card.getByText(`Saved: ${label}`)).toBeVisible();
}

/** Picks `winner` on WINNER and `goals` on GOALS, on the Pool page the browser is on. */
export async function pick(page: Page, winner: string, goals: string): Promise<void> {
	await waitForHydration(page);
	await pickOutcome(page, WINNER.statement, winner);
	await pickOutcome(page, GOALS.statement, goals);
}

// Guarded so screenshots.yml's base capture (before US53) still passes.
async function confirmResolutionIfShown(card: Locator): Promise<void> {
	const yes = card.getByRole('region', { name: 'Confirm resolution' }).getByRole('button', { name: 'Yes' });
	if (await yes.count()) await yes.click();
}

export async function resolve(page: Page, statement: string, winner: string): Promise<void> {
	const card = betCard(page, statement);
	await card.getByLabel('Winning outcome').selectOption({ label: winner });
	await card.getByRole('button', { name: 'Resolve bet' }).click();
	await confirmResolutionIfShown(card);
	await expect(card.getByText(`Resolved — winning outcome: ${winner}`)).toBeVisible();
}

export async function addTextBet(page: Page, statement: string): Promise<void> {
	await page.getByLabel('Bet statement').fill(statement);
	await page.getByLabel('Free text').check();
	await page.getByRole('button', { name: 'Add bet' }).click();
	await expect(betCard(page, statement)).toBeVisible();
}

export async function answerText(page: Page, statement: string, text: string): Promise<void> {
	const card = betCard(page, statement);
	await card.getByRole('textbox', { name: 'Your answer' }).fill(text);
	await card.getByRole('button', { name: /Save answer|Change answer/ }).click();
	await expect(card.getByText(`Saved: ${text}`)).toBeVisible();
}

export async function resolveText(
	page: Page,
	statement: string,
	judgements: Record<string, 'correct' | 'incorrect'>
): Promise<void> {
	const card = betCard(page, statement);
	for (const [who, value] of Object.entries(judgements)) {
		await card.getByRole('combobox', { name: who }).selectOption(value);
	}
	await card.getByRole('button', { name: 'Confirm resolution' }).click();
	await confirmResolutionIfShown(card);
	await expect(card.getByRole('status')).toHaveText('Resolved');
}

/**
 * Makes the User logged in on `page` a Member of the Pool at `path` (US35): they ask to join, and a
 * shortcut approves the request as its Creator would. Against an app without Join requests (the
 * screenshot base), it only opens the Pool.
 */
export async function join(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
	const ask = page.getByRole('button', { name: 'Request to join' });
	if (!(await ask.count())) return;
	await ask.click();
	await expect(page.getByText('Your request to join is pending.')).toBeVisible();
	const { error } = await db
		.from('memberships')
		.update({ status: 'member' })
		.eq('pool_id', path.split('/').pop()!)
		.eq('status', 'requested');
	if (error) throw error;
	await page.reload();
	await waitForHydration(page);
}

/** Moves the deadline of the Pool at `path` into the past: the UI only accepts future ones. */
export async function closePool(path: string): Promise<void> {
	const id = path.split('/').pop()!;
	const { error } = await db
		.from('pools')
		.update({ deadline: '2026-05-31T12:00:00Z', lock_at: null })
		.eq('id', id);
	// Base branch in Screenshots/capture-base has no lock_at column yet.
	if (error?.code === 'PGRST204') {
		const fallback = await db.from('pools').update({ deadline: '2026-05-31T12:00:00Z' }).eq('id', id);
		if (fallback.error) throw fallback.error;
		return;
	}
	if (error) throw error;
}

/** Moves the Pick lock of the Pool at `path` to `lockAt` (default: into the past, while deadline stays future). */
export async function setPoolLockAt(path: string, lockAt: string | null = '2026-05-31T12:00:00Z'): Promise<void> {
	const { error } = await db
		.from('pools')
		.update({ lock_at: lockAt })
		.eq('id', path.split('/').pop()!);
	if (error) throw error;
}

/**
 * Sets the own Pick lock and deadline of the Bet `statement` in the Pool at `path` (US47), for times
 * the UI refuses, such as past ones. Returns false on the base app, which has no Bet times yet.
 */
export async function setBetTimes(
	path: string,
	statement: string,
	times: { lock_at?: string | null; deadline?: string | null }
): Promise<boolean> {
	const { error } = await db
		.from('bets')
		.update(times)
		.eq('pool_id', path.split('/').pop()!)
		.eq('statement', statement);
	if (error?.code === 'PGRST204') return false;
	if (error) throw error;
	return true;
}

/** Moves a Pool's reveal moment to `iso` (US48), for example into the past to reveal it. */
export async function setRevealAt(path: string, iso: string): Promise<void> {
	const { error } = await db
		.from('pools')
		.update({ reveal_at: iso })
		.eq('id', path.split('/').pop()!);
	if (error) throw error;
}

/**
 * Pins `created_at` on `userName`'s pending Join request for the Pool at `path`: Postgres stamps
 * `DEFAULT now()` on insert, which varies between the base and PR runs of `screenshots.yml`.
 */
export async function pinJoinRequestTime(
	path: string,
	userName: string,
	createdAt = '2026-06-01T11:30:00Z'
): Promise<void> {
	const { data: user, error: userError } = await db.from('users').select('id').eq('name', userName).single();
	if (userError) throw userError;
	const { error } = await db
		.from('memberships')
		.update({ created_at: createdAt })
		.eq('pool_id', path.split('/').pop()!)
		.eq('user_id', user.id)
		.eq('status', 'requested');
	if (error) throw error;
}
