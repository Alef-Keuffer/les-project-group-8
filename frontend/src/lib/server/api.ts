import { API_URL } from '$app/env/private';
import type { Bet, CurrentUser, ResolveBetInput, CreateBetInput, CreatePoolInput, FormerMember, JoinRequest, LeaderboardEntry, Membership, Pick, PickAnswer, PlayedPools, Pool, PoolQuery, PoolSummary, PoolView, UpdateBetInput, UpdateMeInput, UpdatePoolInput, UserRecord, UserSummary } from '#lib/types.ts';

const TIMEOUT_MS = 15_000;

/** Flask's 403 for a token whose Account has no User; its other 403s are business rules. */
const NO_USER = 'No user exists for this account.';

export class ApiError extends Error {
	status: number;

	constructor(
		message: string,
		status: number
	) {
		super(message);
		this.name = 'ApiError';
		this.status = status;
	}

	/** The token's Account has no User. Flask says so only in the message, which only this module reads. */
	get noUser(): boolean {
		return this.status === 403 && this.message === NO_USER;
	}
}

function apiBase(): string {
	// Read at request time (not module load) so `vite build` works without API_URL.
	if (!API_URL) {
		throw new ApiError('API_URL is not configured. Set it in frontend/.env.', 0);
	}
	return `${API_URL.replace(/\/+$/, '')}/api`;
}

type RequestOptions = {
	method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
	/** Sent as JSON. */
	body?: unknown;
	/** The logged-in Account's Supabase access token; Flask verifies it (ADR 0001). */
	accessToken?: string;
};

async function request<T>(
	path: string,
	{
		method = 'GET',
		body,
		accessToken
	}: RequestOptions = {}
): Promise<T> {
	const url = `${apiBase()}${path}`;
	const headers = new Headers({ accept: 'application/json' });
	if (body !== undefined) {
		headers.set('content-type', 'application/json');
	}
	if (accessToken) {
		headers.set('authorization', `Bearer ${accessToken}`);
	}

	let response: Response;
	try {
		response = await fetch(url, {
			method,
			headers,
			body: body === undefined ? undefined : JSON.stringify(body),
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch {
		throw new ApiError('Could not reach the backend. Is Flask running?', 0);
	}

	const text = await response.text();
	let data: unknown = null;
	if (text) {
		try {
			data = JSON.parse(text);
		} catch {
			data = null;
		}
	}

	if (!response.ok) {
		const message =
			data && typeof data === 'object' && 'error' in data
				? String((data as { error: unknown }).error)
				: `The backend returned ${response.status}.`;
		throw new ApiError(message, response.status);
	}

	return data as T;
}

/** Home's list (US39, searched by name in US40, filtered by Creator in US41 and Member in US42); `mine` needs the User's token. */
export function listPools(query: Partial<PoolQuery> = {}, accessToken?: string): Promise<PoolSummary[]> {
	const params = new URLSearchParams();
	if (query.scope) params.set('scope', query.scope);
	if (query.status) params.set('status', query.status);
	if (query.scope === 'mine' && query.role) params.set('role', query.role);
	if (query.name) params.set('name', query.name);
	if (query.regex) params.set('regex', 'true');
	if (query.creator) params.set('creator', query.creator);
	if (query.member) params.set('member', query.member);
	const search = params.size ? `?${params}` : '';
	return request<PoolSummary[]>(`/pools${search}`, { accessToken });
}

/**
 * With a token, the Pool says whether its User is a Member or has a pending Join request. A viewer
 * who can't read an unlisted Pool gets its preview (US37).
 */
export function getPool(poolId: string, accessToken?: string): Promise<PoolView> {
	return request<PoolView>(`/pools/${encodeURIComponent(poolId)}`, { accessToken });
}

const poolPath = (poolId: string, rest: string) => `/pools/${encodeURIComponent(poolId)}${rest}`;

/** Asks to join as the token's User; asking again while pending changes nothing (US35). */
export function requestToJoin(poolId: string, accessToken: string): Promise<Membership> {
	return request<Membership>(poolPath(poolId, '/requests'), { method: 'POST', accessToken });
}

export async function cancelJoinRequest(poolId: string, accessToken: string): Promise<void> {
	await request(poolPath(poolId, '/requests/me'), { method: 'DELETE', accessToken });
}

/** The pending Join requests, oldest first; only the Pool's Creator may list them. */
export function listJoinRequests(poolId: string, accessToken: string): Promise<JoinRequest[]> {
	return request<JoinRequest[]>(poolPath(poolId, '/requests'), { accessToken });
}

export function approveJoinRequest(poolId: string, userId: string, accessToken: string): Promise<Membership> {
	return request<Membership>(poolPath(poolId, `/requests/${encodeURIComponent(userId)}/approve`), {
		method: 'POST',
		accessToken
	});
}

/** Approves every pending Join request on a Pool before its Pick lock (US49). */
export function approveAllJoinRequests(poolId: string, accessToken: string): Promise<Membership[]> {
	return request<Membership[]>(poolPath(poolId, '/requests/approve'), {
		method: 'POST',
		accessToken
	});
}

export async function rejectJoinRequest(poolId: string, userId: string, accessToken: string): Promise<void> {
	await request(poolPath(poolId, `/requests/${encodeURIComponent(userId)}`), { method: 'DELETE', accessToken });
}

/** The Creator removes a Member, keeping their Picks (ADR 0008) or deleting them (US38). */
export async function removeMember(
	poolId: string,
	userId: string,
	picks: 'keep' | 'delete',
	accessToken: string
): Promise<void> {
	await request(poolPath(poolId, `/members/${encodeURIComponent(userId)}?picks=${picks}`), {
		method: 'DELETE',
		accessToken
	});
}

/** The Users with Picks here who are no longer Members; only the Creator may list them (US38). */
export function listFormerMembers(poolId: string, accessToken: string): Promise<FormerMember[]> {
	return request<FormerMember[]>(poolPath(poolId, '/former-members'), { accessToken });
}

export async function deleteFormerMemberPicks(poolId: string, userId: string, accessToken: string): Promise<void> {
	await request(poolPath(poolId, `/former-members/${encodeURIComponent(userId)}/picks`), {
		method: 'DELETE',
		accessToken
	});
}

/** Ends the token's User's membership; their Picks stay (ADR 0008). */
export async function leavePool(poolId: string, accessToken: string): Promise<void> {
	await request(poolPath(poolId, '/members/me'), { method: 'DELETE', accessToken });
}

/** An unlisted Pool's Leaderboard needs a Member's token (US37). */
export function getLeaderboard(poolId: string, accessToken?: string): Promise<LeaderboardEntry[]> {
	return request<LeaderboardEntry[]>(`/pools/${encodeURIComponent(poolId)}/leaderboard`, { accessToken });
}

/**
 * One User's wins and losses over the resolved Bets in the selected Pools; each Pool counts once.
 * An unlisted Pool counts only for a viewer who is its Member (US37).
 */
export function getUserRecord(userId: string, poolIds: string[], accessToken?: string): Promise<UserRecord> {
	const query = new URLSearchParams();
	for (const poolId of poolIds) {
		query.append('pool', poolId);
	}
	return request<UserRecord>(`/users/${encodeURIComponent(userId)}/record?${query}`, { accessToken });
}

/**
 * The User and the closed Pools they played that the viewer can read, by name: what their Record
 * page offers (US34). An unlisted Pool shows only to a viewer who is its Member (US37).
 */
export function listPlayedPools(userId: string, accessToken?: string): Promise<PlayedPools> {
	return request<PlayedPools>(`/users/${encodeURIComponent(userId)}/record/pools`, { accessToken });
}

/** Public User name search for the Creator and Member type-aheads: 2+ characters, at most 10 Users (US41). */
export function searchUsers(name: string): Promise<UserSummary[]> {
	const query = new URLSearchParams({ name });
	return request<UserSummary[]>(`/users?${query}`);
}

/** The User the access token belongs to, including personal settings (US53). */
export function getCurrentUser(accessToken: string): Promise<CurrentUser> {
	return request<CurrentUser>('/me', { accessToken });
}

/** Updates the token's User (display name and/or personal settings); omitted fields stay as they are. */
export function updateCurrentUser(input: UpdateMeInput, accessToken: string): Promise<CurrentUser> {
	return request<CurrentUser>('/me', {
		method: 'PATCH',
		body: input,
		accessToken
	});
}

/** Flask makes the token's User the creator and decider. */
export function createPool(
	input: CreatePoolInput,
	accessToken: string
): Promise<Pool> {
	return request<Pool>('/pools', {
		method: 'POST',
		body: input,
		accessToken
	});
}

/** The Creator's changes to a Pool; a field left out keeps its value (US45, US49). */
export function updatePool(poolId: string, input: UpdatePoolInput, accessToken: string): Promise<Pool> {
	return request<Pool>(poolPath(poolId, ''), { method: 'PATCH', body: input, accessToken });
}

export function deletePool(poolId: string, accessToken: string): Promise<void> {
	return request<void>(poolPath(poolId, ''), { method: 'DELETE', accessToken });
}

/** The Creator closes picking now: the deadline becomes this moment, and the Pool never reopens (ADR 0009). */
export function closePicking(poolId: string, accessToken: string): Promise<Pool> {
	return request<Pool>(poolPath(poolId, '/close'), { method: 'POST', accessToken });
}

/** The Creator locks picks now: `lock_at` becomes this moment while Picks stay hidden until the deadline (US46). */
export function lockPicks(poolId: string, accessToken: string): Promise<Pool> {
	return request<Pool>(poolPath(poolId, '/lock'), { method: 'POST', accessToken });
}

/** The Creator reveals now: closed Bets reveal at once, open ones at their deadline (US48). */
export function revealNow(poolId: string, accessToken: string): Promise<Pool> {
	return request<Pool>(poolPath(poolId, '/reveal'), { method: 'POST', accessToken });
}

export function createBet(
	poolId: string,
	input: CreateBetInput,
	accessToken: string
): Promise<Bet> {
	return request<Bet>(`/pools/${encodeURIComponent(poolId)}/bets`, {
		method: 'POST',
		body: input,
		accessToken
	});
}

/** The Creator's changes to an open Bet; with Picks, only statement and presentation change (US50). */
export function updateBet(betId: string, input: UpdateBetInput, accessToken: string): Promise<Bet> {
	return request<Bet>(`/bets/${encodeURIComponent(betId)}`, {
		method: 'PATCH',
		body: input,
		accessToken
	});
}

export function deleteBet(betId: string, accessToken: string): Promise<void> {
	return request<void>(`/bets/${encodeURIComponent(betId)}`, { method: 'DELETE', accessToken });
}

/** The Creator locks one Bet's Picks now: its own `lock_at` becomes this moment (US47, AC 47.6). */
export function lockBet(betId: string, accessToken: string): Promise<Bet> {
	return request<Bet>(`/bets/${encodeURIComponent(betId)}/lock`, { method: 'POST', accessToken });
}

/** The Creator closes picking on one Bet now: its own `deadline` becomes this moment (US47, AC 47.6). */
export function closeBet(betId: string, accessToken: string): Promise<Bet> {
	return request<Bet>(`/bets/${encodeURIComponent(betId)}/close`, { method: 'POST', accessToken });
}

export function resolveBet(
	poolId: string,
	betId: string,
	input: ResolveBetInput,
	accessToken: string
): Promise<Bet> {
	return request<Bet>(`/pools/${encodeURIComponent(poolId)}/bets/${encodeURIComponent(betId)}/resolve`, {
		method: 'POST',
		body: input,
		accessToken
	});
}

/** The viewer's own Picks plus those they can see under the Pool's reveal rule. */
export async function listPicks(
	poolId: string,
	accessToken?: string
): Promise<Pick[]> {
	const body = await request<{ picks: Pick[] }>(
		`/pools/${encodeURIComponent(poolId)}/picks`,
		{ accessToken }
	);
	return body.picks;
}

/** Saves or replaces the logged-in User's pick. */
export function savePick(
	poolId: string,
	betId: string,
	answer: PickAnswer,
	accessToken: string
): Promise<Pick> {
	return request<Pick>(`/pools/${encodeURIComponent(poolId)}/bets/${encodeURIComponent(betId)}/picks`, {
		method: 'POST',
		body: answer,
		accessToken
	});
}

/** Withdraws the logged-in Member's Pick before the Bet locks. */
export function withdrawPick(poolId: string, betId: string, accessToken: string): Promise<void> {
	return request<void>(poolPath(poolId, `/bets/${encodeURIComponent(betId)}/picks/me`), { method: 'DELETE', accessToken });
}
