import type { Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { logIn, newAccount, PASSWORD } from './account.ts';

// Until Resolution has a UI (#73), setup writes Users, passed deadlines, Picks and winning Outcomes
// straight to the database; the browser only reads. playwright.config.ts refuses a non-local
// SUPABASE_URL, so this secret key is always the throwaway stack's (ADR 0005).
declare const process: { env: Record<string, string | undefined> }; // no @types/node here
const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_KEY!, {
	auth: { persistSession: false }
});

const DAY_MS = 86_400_000;

/** Throws on a failed write, so a broken setup fails here rather than as a wrong page. */
async function write<T>(query: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
	const { data, error } = await query;
	if (error) throw error;
	return data!;
}

/** Creates a confirmed Account through Supabase Auth; the sign-up trigger adds the User row. */
export async function seedUser(
	accountOrName: string | ReturnType<typeof newAccount> = newAccount()
): Promise<{ id: string; email: string; name: string }> {
	const account = typeof accountOrName === 'string'
		? { ...newAccount(), name: accountOrName }
		: accountOrName;
	const { user } = await write<{ user: { id: string } | null }>(
		db.auth.admin.createUser({
			email: account.email,
			password: PASSWORD,
			email_confirm: true,
			user_metadata: { name: account.name }
		})
	);
	return { id: user!.id, email: account.email, name: account.name };
}

/** Creates a User (a fresh one by default) and logs the browser in as them, on `/`. */
export async function logInAsNewUser(
	page: Page,
	account = newAccount()
): Promise<{ id: string; email: string; name: string }> {
	const user = await seedUser(account);
	await page.goto('/login');
	await logIn(page, user.email);
	await page.waitForURL('/');
	return user;
}

/**
 * A Pool whose deadline passed yesterday, or is `deadlineInMs` from now. Listed unless asked, so
 * anyone reads it, as the ACs written before US37 assume.
 */
export async function seedPool(
	creatorId: string,
	{
		deadlineInMs = -DAY_MS,
		name = `Pool ${crypto.randomUUID().slice(0, 8)}`,
		listed = true
	}: { deadlineInMs?: number; name?: string; listed?: boolean } = {}
): Promise<string> {
	const [pool] = await write(
		db
			.from('pools')
			.insert({
				name,
				description: '',
				deadline: new Date(Date.now() + deadlineInMs).toISOString(),
				creator_id: creatorId,
				decider_id: creatorId,
				listed
			})
			.select('id')
	);
	return pool.id;
}

/** A radio Bet with the given Outcomes; returns each Outcome's id by label. */
export async function seedBet(
	poolId: string,
	labels: string[],
	statement = 'Who wins?'
): Promise<{ id: string; poolId: string; outcomes: Record<string, string> }> {
	const [bet] = await write(
		db.from('bets').insert({ pool_id: poolId, statement, presentation: 'radio' }).select('id')
	);
	const outcomes = await write(
		db
			.from('outcomes')
			.insert(labels.map((label, position) => ({ bet_id: bet.id, label, position })))
			.select('id, label')
	);
	return { id: bet.id, poolId, outcomes: Object.fromEntries(outcomes.map((o) => [o.label, o.id])) };
}

export type SeededBet = Awaited<ReturnType<typeof seedBet>>;

/** A free-text Bet in the Pool. */
export async function seedTextBet(poolId: string, statement = 'Who scores first?'): Promise<{ id: string; poolId: string }> {
	const [bet] = await write(
		db.from('bets').insert({ pool_id: poolId, statement, presentation: 'radio', answer_type: 'text' }).select('id')
	);
	return { id: bet.id, poolId };
}

/** Check the cascade in the local database, including Picks hidden in the UI. */
export async function betRowCounts(betId: string): Promise<{ bets: number; outcomes: number; picks: number }> {
	const [bets, outcomes, picks] = await Promise.all([
		write(db.from('bets').select('id').eq('id', betId).limit(1)),
		write(db.from('outcomes').select('id').eq('bet_id', betId)),
		write(db.from('picks').select('id').eq('bet_id', betId))
	]);
	return { bets: bets.length, outcomes: outcomes.length, picks: picks.length };
}

/** Use the original Bet ids to find any Outcomes or Picks left after deleting the Pool. */
export async function poolRows(poolId: string, betIds: string[]) {
	const [pools, bets, outcomes, picks] = await Promise.all([
		write(db.from('pools').select('*').eq('id', poolId)),
		write(db.from('bets').select('*').eq('pool_id', poolId).order('id')),
		write(db.from('outcomes').select('*').in('bet_id', betIds).order('id')),
		write(db.from('picks').select('*').in('bet_id', betIds).order('id'))
	]);
	return { pools, bets, outcomes, picks };
}

/** Makes the User a Member of the Pool (US35), if they are not one already. */
export async function seedMember(poolId: string, userId: string): Promise<void> {
	await write(
		db
			.from('memberships')
			.upsert({ pool_id: poolId, user_id: userId, status: 'member' }, { onConflict: 'pool_id,user_id', ignoreDuplicates: true })
	);
}

/** Only Members pick (US35), so the picker becomes one first; otherwise they'd show as a former Member (US38). */
export async function seedPick(bet: SeededBet, userId: string, label: string): Promise<void> {
	await seedMember(bet.poolId, userId);
	await write(db.from('picks').insert({ bet_id: bet.id, user_id: userId, outcome_id: bet.outcomes[label] }));
}

export async function seedTextPick(bet: { id: string; poolId: string }, userId: string, answerText: string): Promise<void> {
	await seedMember(bet.poolId, userId);
	await write(db.from('picks').insert({ bet_id: bet.id, user_id: userId, answer_text: answerText }));
}

export async function resolve(bet: SeededBet, label: string): Promise<void> {
	await write(db.from('bets').update({ winning_outcome_id: bet.outcomes[label] }).eq('id', bet.id));
}

/** Gives a User `wins` winning and `losses` losing resolved Picks on new Bets in the Pool. */
export async function seedRecord(poolId: string, userId: string, wins: number, losses: number): Promise<void> {
	for (const label of [...Array(wins).fill('Right'), ...Array(losses).fill('Wrong')]) {
		const bet = await seedBet(poolId, ['Right', 'Wrong']);
		await seedPick(bet, userId, label);
		await resolve(bet, 'Right');
	}
}

export async function poolName(poolId: string): Promise<string> {
	const [pool] = await write<{ name: string }[]>(db.from('pools').select('name').eq('id', poolId));
	return pool.name;
}
