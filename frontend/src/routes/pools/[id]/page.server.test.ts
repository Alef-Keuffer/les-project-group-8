import { isActionFailure, isRedirect, type Cookies } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	ApiError,
	closeBet,
	createBet,
	deleteBet,
	deletePool,
	getLeaderboard,
	getPool,
	listJoinRequests,
	listPicks,
	lockBet,
	lockPicks,
	revealNow,
	updateBet,
	updateCurrentUser,
	updatePool,
	withdrawPick
} from '#lib/server/api.ts';
import type { Pool, PoolPreview } from '#lib/types.ts';
import { actions, load } from './+page.server.ts';

vi.mock(import('#lib/server/api.ts'), async (importOriginal) => ({
	...(await importOriginal()),
	closeBet: vi.fn(),
	createBet: vi.fn(),
	deleteBet: vi.fn(),
	deletePool: vi.fn(),
	getLeaderboard: vi.fn(),
	getPool: vi.fn(),
	listJoinRequests: vi.fn(),
	listPicks: vi.fn(),
	lockBet: vi.fn(),
	lockPicks: vi.fn(),
	revealNow: vi.fn(),
	updateBet: vi.fn(),
	updateCurrentUser: vi.fn(),
	updatePool: vi.fn(),
	withdrawPick: vi.fn()
}));

const creator = { id: 'user-1', name: 'Ana' };
const session = { access_token: 'test-token' };
const preview: PoolPreview = {
	view: 'preview',
	id: 'pool-1',
	name: 'Unlisted Pool',
	description: '',
	deadline: '2030-06-15T12:30:00Z',
	status: 'OPEN',
	creator,
	listed: false,
	membership: 'none'
};
const fullPool: Pool = {
	...preview,
	view: 'full',
	lock_at: null,
	pick_visibility: 'at_bet_deadline',
	reveal_at: null,
	decider: creator,
	bets: [],
	created_at: '2026-01-01T00:00:00Z',
	membership: 'member',
	members: [creator]
};

function poolPage() {
	const locals = { session } as unknown as App.Locals;
	const deleteCookie = vi.fn();
	const cookies = {
		getAll: () => [{ name: 'sb-test-auth-token' }, { name: 'preferences' }],
		delete: deleteCookie
	} as unknown as Cookies;
	const event = {
		params: { id: preview.id },
		locals,
		cookies,
		url: new URL('https://bets.example/pools/pool-1?created'),
		parent: async () => ({ user: creator })
	} as unknown as Parameters<typeof load>[0];
	return { locals, deleteCookie, run: () => load(event) };
}

describe('Pool page load', () => {
	beforeEach(() => {
		vi.resetAllMocks();
	});

	it.each([
		{ sessionState: 'valid', expired: false },
		{ sessionState: 'expired', expired: true }
	])('loads only the preview with a $sessionState session', async ({ expired }) => {
		const read = vi.mocked(getPool);
		if (expired) read.mockRejectedValueOnce(new ApiError('Expired session.', 401));
		read.mockResolvedValueOnce(preview);
		const { locals, deleteCookie, run } = poolPage();

		expect(await run()).toEqual({
			pool: preview,
			picks: [],
			pickLoadError: null,
			leaderboard: [],
			leaderboardLoadError: null,
			pendingRequests: 0,
			created: false,
			loadError: null
		});
		expect(getPool).toHaveBeenNthCalledWith(1, preview.id, session.access_token);
		if (expired) {
			expect(getPool).toHaveBeenNthCalledWith(2, preview.id);
			expect(locals.session).toBeNull();
			expect(deleteCookie).toHaveBeenCalledExactlyOnceWith('sb-test-auth-token', { path: '/' });
		} else {
			expect(getPool).toHaveBeenCalledTimes(1);
			expect(locals.session).toBe(session);
			expect(deleteCookie).not.toHaveBeenCalled();
		}
		expect(listPicks).not.toHaveBeenCalled();
		expect(getLeaderboard).not.toHaveBeenCalled();
		expect(listJoinRequests).not.toHaveBeenCalled();
	});

	it.each([
		{ status: 401, clearsSession: true, pickLoadError: null },
		{ status: 403, clearsSession: false, pickLoadError: null },
		{ status: 502, clearsSession: false, pickLoadError: 'Picks request failed.' }
	])('handles a $status Picks response on the full page', async ({ status, clearsSession, pickLoadError }) => {
		vi.mocked(getPool).mockResolvedValueOnce(fullPool);
		const leaderboard = [{ user: creator, wins: 1, losses: 0, rank: 1, former_member: false }];
		vi.mocked(getLeaderboard).mockResolvedValueOnce(leaderboard);
		vi.mocked(listJoinRequests).mockResolvedValueOnce([{ user: creator, created_at: preview.deadline }]);
		vi.mocked(listPicks).mockRejectedValueOnce(new ApiError('Picks request failed.', status));
		const { locals, deleteCookie, run } = poolPage();

		expect(await run()).toEqual({
			pool: fullPool,
			picks: [],
			pickLoadError,
			leaderboard,
			leaderboardLoadError: null,
			pendingRequests: 1,
			created: true,
			loadError: null
		});
		expect(getLeaderboard).toHaveBeenCalledWith(fullPool.id, session.access_token);
		expect(listJoinRequests).toHaveBeenCalledWith(fullPool.id, session.access_token);
		expect(locals.session).toBe(clearsSession ? null : session);
		expect(deleteCookie).toHaveBeenCalledTimes(clearsSession ? 1 : 0);
	});
});

function poolActionEvent(
	entries: Record<string, string>,
	currentSession: { access_token: string } | null = session,
	action = 'updatePool'
) {
	const formData = new FormData();
	for (const [key, value] of Object.entries(entries)) {
		formData.set(key, value);
	}
	const locals = { session: currentSession } as unknown as App.Locals;
	const cookies = {
		getAll: () => [],
		delete: vi.fn()
	} as unknown as Cookies;
	const readFormData = vi.fn(async () => formData);
	return {
		event: {
			params: { id: fullPool.id },
			request: { formData: readFormData } as unknown as Request,
			locals,
			cookies,
			url: new URL(`https://bets.example/pools/pool-1?/${action}`)
		} as unknown as Parameters<typeof actions.deleteBet>[0],
		readFormData
	};
}

describe('Pool page updatePool action', () => {
	beforeEach(() => {
		vi.resetAllMocks();
	});

	it('redirects unauthenticated visitors to login before reading or validating fields', async () => {
		const { event, readFormData } = poolActionEvent(
			{
				name: '',
				description: 'x'.repeat(501),
				deadline: 'not-a-date'
			},
			null
		);

		try {
			await actions.updatePool(event);
			expect.unreachable('Expected login redirect');
		} catch (err) {
			expect(isRedirect(err)).toBe(true);
			if (isRedirect(err)) {
				expect(err.status).toBe(303);
				expect(err.location).toBe('/login?redirectTo=%2Fpools%2Fpool-1');
			}
		}
		expect(readFormData).not.toHaveBeenCalled();
		expect(updatePool).not.toHaveBeenCalled();
	});

	it('sends trimmed name, description, listed and normalized deadline for an open pool', async () => {
		vi.mocked(updatePool).mockResolvedValueOnce(fullPool);
		const { event } = poolActionEvent({
			name: '  Updated Derby  ',
			description: '  New rules.  ',
			listed: 'on',
			deadline: '2030-06-15T12:30:00Z'
		});
		const result = await actions.updatePool(event);
		expect(updatePool).toHaveBeenCalledWith(
			fullPool.id,
			{
				name: 'Updated Derby',
				description: 'New rules.',
				listed: true,
				deadline: '2030-06-15T12:30:00.000Z'
			},
			session.access_token
		);
		expect(result).toEqual({ action: 'updatePool', saved: true });
	});

	it('sends lock_at when set and null when cleared (46.1, 46.7)', async () => {
		vi.mocked(updatePool).mockResolvedValue({ ...fullPool, lock_at: '2030-06-14T12:30:00.000Z' });
		const setEvent = poolActionEvent({
			name: 'Updated Derby',
			description: '',
			listed: 'on',
			deadline: '2030-06-15T12:30:00Z',
			lock_at: '2030-06-14T12:30:00Z'
		});
		expect(await actions.updatePool(setEvent.event)).toEqual({ action: 'updatePool', saved: true });
		expect(updatePool).toHaveBeenCalledWith(
			fullPool.id,
			{
				name: 'Updated Derby',
				description: '',
				listed: true,
				deadline: '2030-06-15T12:30:00.000Z',
				lock_at: '2030-06-14T12:30:00.000Z'
			},
			session.access_token
		);

		const clearEvent = poolActionEvent({
			name: 'Updated Derby',
			description: '',
			listed: 'on',
			deadline: '2030-06-15T12:30:00Z',
			lock_at: ''
		});
		expect(await actions.updatePool(clearEvent.event)).toEqual({ action: 'updatePool', saved: true });
		expect(updatePool).toHaveBeenLastCalledWith(
			fullPool.id,
			{
				name: 'Updated Derby',
				description: '',
				listed: true,
				deadline: '2030-06-15T12:30:00.000Z',
				lock_at: null
			},
			session.access_token
		);
	});

	it('locks picks now via lockPicks action (46.3)', async () => {
		vi.mocked(lockPicks).mockResolvedValueOnce({ ...fullPool, status: 'LOCKED', lock_at: '2026-12-15T12:00:00Z' });
		const { event } = poolActionEvent({});
		const result = await actions.lockPicks(event);
		expect(lockPicks).toHaveBeenCalledWith(fullPool.id, session.access_token);
		expect(result).toEqual({ action: 'lockPicks', saved: true });
	});

	it('sends Pick visibility and keeps the exact reveal time (48.1, 48.5)', async () => {
		const revealAt = '2030-06-15T13:30:12.345678Z';
		vi.mocked(updatePool).mockResolvedValueOnce({
			...fullPool,
			pick_visibility: 'at_reveal_time',
			reveal_at: revealAt
		});
		const { event } = poolActionEvent({
			name: 'Derby',
			description: '',
			pick_visibility: 'at_reveal_time',
			reveal_at: revealAt
		});
		expect(await actions.updatePool(event)).toEqual({ action: 'updatePool', saved: true });
		expect(updatePool).toHaveBeenCalledWith(
			fullPool.id,
			{
				name: 'Derby',
				description: '',
				listed: false,
				pick_visibility: 'at_reveal_time',
				reveal_at: revealAt
			},
			session.access_token
		);
	});

	it('rejects a missing reveal time before calling the API (48.1)', async () => {
		const { event } = poolActionEvent({
			name: 'Derby',
			description: '',
			pick_visibility: 'at_reveal_time'
		});
		const result = await actions.updatePool(event);
		expect(updatePool).not.toHaveBeenCalled();
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(400);
			expect(result.data).toMatchObject({ fields: { reveal_at: 'Choose a reveal time.' } });
		}
	});

	it('reveals now via revealNow action (48.5)', async () => {
		vi.mocked(revealNow).mockResolvedValueOnce(fullPool);
		const { event } = poolActionEvent({}, session, 'revealNow');
		await expect(actions.revealNow(event)).resolves.toEqual({ action: 'revealNow', saved: true });
		expect(revealNow).toHaveBeenCalledExactlyOnceWith(fullPool.id, session.access_token);
	});

	it('returns the API refusal when Reveal now would hide a revealed Bet', async () => {
		vi.mocked(revealNow).mockRejectedValueOnce(new ApiError('A revealed bet can never be hidden again.', 409));
		const { event } = poolActionEvent({}, session, 'revealNow');
		const result = await actions.revealNow(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(409);
			expect(result.data).toEqual({ action: 'revealNow', error: 'A revealed bet can never be hidden again.' });
		}
	});

	it('sends name, description and listed without deadline when deadline is omitted (closed pool)', async () => {
		vi.mocked(updatePool).mockResolvedValueOnce({ ...fullPool, status: 'CLOSED', listed: false });
		const { event } = poolActionEvent({
			name: 'Updated Derby',
			description: ''
		});
		const result = await actions.updatePool(event);
		expect(updatePool).toHaveBeenCalledWith(
			fullPool.id,
			{
				name: 'Updated Derby',
				description: '',
				listed: false
			},
			session.access_token
		);
		expect(result).toEqual({ action: 'updatePool', saved: true });
	});

	it('rejects invalid name and description with create form errors without calling the API', async () => {
		const { event } = poolActionEvent({
			name: '   ',
			description: 'x'.repeat(501),
			listed: 'on',
			deadline: '2030-06-15T12:30:00Z'
		});
		const result = await actions.updatePool(event);
		expect(updatePool).not.toHaveBeenCalled();
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(400);
			expect(result.data).toEqual({
				action: 'updatePool',
				error: 'Please fix the errors below.',
				fields: {
					name: 'Name cannot be empty.',
					description: 'Description must be at most 500 characters.'
				},
				values: {
					name: '',
					description: 'x'.repeat(501),
					listed: true,
					deadline: '2030-06-15T12:30:00Z'
				}
			});
		}
	});

	it('preserves submitted values when the API refuses the edit (403 / 409)', async () => {
		vi.mocked(updatePool).mockRejectedValueOnce(new ApiError("Only the pool's creator can edit the pool.", 403));
		const { event } = poolActionEvent({
			name: 'Hijacked',
			description: 'Nope'
		});
		const result = await actions.updatePool(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(403);
			expect(result.data).toEqual({
				action: 'updatePool',
				error: "Only the pool's creator can edit the pool.",
				values: {
					name: 'Hijacked',
					description: 'Nope',
					listed: false
				}
			});
		}
	});
});

describe('Pool page deletePool action', () => {
	beforeEach(() => {
		vi.resetAllMocks();
	});

	it('deletes the current Pool as the signed-in User and redirects home (52.2)', async () => {
		vi.mocked(deletePool).mockResolvedValueOnce(undefined);
		const { event } = poolActionEvent({}, session, 'deletePool');
		await expect(actions.deletePool(event)).rejects.toMatchObject({ status: 303, location: '/' });
		expect(deletePool).toHaveBeenCalledExactlyOnceWith(fullPool.id, session.access_token);
	});

	it('redirects signed-out visitors to login without attempting a deletion', async () => {
		const { event } = poolActionEvent({}, null, 'deletePool');
		await expect(actions.deletePool(event)).rejects.toMatchObject({
			status: 303,
			location: '/login?redirectTo=%2Fpools%2Fpool-1'
		});
		expect(deletePool).not.toHaveBeenCalled();
	});

	it.each([403, 404, 409])('returns API status %s without redirecting home', async (status) => {
		vi.mocked(deletePool).mockRejectedValueOnce(new ApiError('Cannot delete this pool.', status));
		const { event } = poolActionEvent({}, session, 'deletePool');
		const result = await actions.deletePool(event);
		expect(isActionFailure(result)).toBe(true);
		expect(result).toMatchObject({ status, data: { action: 'deletePool', error: 'Cannot delete this pool.' } });
	});
});

describe('Pool page deleteBet action', () => {
	beforeEach(() => {
		vi.resetAllMocks();
	});

	it('deletes the specified Bet with the session token', async () => {
		const { event } = poolActionEvent({ bet_id: ' bet-1 ' }, session, 'deleteBet');
		await expect(actions.deleteBet(event)).resolves.toEqual({
			action: 'deleteBet',
			betId: 'bet-1',
			deleted: true
		});
		expect(deleteBet).toHaveBeenCalledExactlyOnceWith('bet-1', session.access_token);
	});

	it.each([403, 404, 409])('returns API status %s and scopes the message to the Bet', async (status) => {
		vi.mocked(deleteBet).mockRejectedValueOnce(new ApiError('Cannot delete this bet.', status));
		const { event } = poolActionEvent({ bet_id: 'bet-1' }, session, 'deleteBet');
		const result = await actions.deleteBet(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(status);
			expect(result.data).toEqual({ action: 'deleteBet', betId: 'bet-1', error: 'Cannot delete this bet.' });
		}
	});
});

describe.each([
	['lockBet', lockBet],
	['closeBet', closeBet]
] as const)('Pool page %s action (47.6)', (action, call) => {
	beforeEach(() => {
		vi.resetAllMocks();
	});

	it('changes only the specified Bet with the session token', async () => {
		const { event } = poolActionEvent({ bet_id: ' bet-1 ' }, session, action);
		await expect(actions[action](event)).resolves.toEqual({ action, betId: 'bet-1', saved: true });
		expect(call).toHaveBeenCalledExactlyOnceWith('bet-1', session.access_token);
	});

	it('refuses a form without a Bet before calling the API', async () => {
		const { event } = poolActionEvent({}, session, action);
		const result = await actions[action](event);
		expect(isActionFailure(result) && result.status).toBe(400);
		expect(call).not.toHaveBeenCalled();
	});

	it.each([403, 409])('returns API status %s and scopes the message to the Bet', async (status) => {
		vi.mocked(call).mockRejectedValueOnce(new ApiError('Picks are already locked for this bet.', status));
		const { event } = poolActionEvent({ bet_id: 'bet-1' }, session, action);
		const result = await actions[action](event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(status);
			expect(result.data).toEqual({ action, betId: 'bet-1', error: 'Picks are already locked for this bet.' });
		}
	});
});

describe('Pool page withdrawPick action', () => {
	beforeEach(() => {
		vi.resetAllMocks();
	});

	it('withdraws the Pick of the signed-in Member with the session token (56.1)', async () => {
		const { event } = poolActionEvent({ bet_id: ' bet-1 ' }, session, 'withdrawPick');
		await expect(actions.withdrawPick(event)).resolves.toEqual({
			action: 'withdrawPick',
			betId: 'bet-1',
			withdrawn: true
		});
		expect(withdrawPick).toHaveBeenCalledExactlyOnceWith('pool-1', 'bet-1', session.access_token);
	});

	it.each([403, 404, 409])('returns API status %s and scopes the message to the Bet', async (status) => {
		vi.mocked(withdrawPick).mockRejectedValueOnce(new ApiError('Picks are locked for this pool.', status));
		const { event } = poolActionEvent({ bet_id: 'bet-1' }, session, 'withdrawPick');
		const result = await actions.withdrawPick(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(status);
			expect(result.data).toEqual({ action: 'withdrawPick', betId: 'bet-1', error: 'Picks are locked for this pool.' });
		}
	});
});

function updateBetEvent(
	fields: Record<string, string | string[]>,
	{ withSession = true }: { withSession?: boolean } = {}
) {
	const locals = { session: withSession ? session : null } as unknown as App.Locals;
	const deleteCookie = vi.fn();
	const cookies = {
		getAll: () => [{ name: 'sb-test-auth-token' }],
		delete: deleteCookie
	} as unknown as Cookies;
	const form = new FormData();
	for (const [key, value] of Object.entries(fields)) {
		if (Array.isArray(value)) {
			for (const item of value) form.append(key, item);
		} else {
			form.set(key, value);
		}
	}
	const event = {
		params: { id: preview.id },
		locals,
		cookies,
		url: new URL('https://bets.example/pools/pool-1?/updateBet'),
		request: new Request('https://bets.example/pools/pool-1?/updateBet', { method: 'POST', body: form })
	} as unknown as Parameters<typeof actions.updateBet>[0];
	return { locals, deleteCookie, event };
}

describe('updateBet action (US50)', () => {
	beforeEach(() => {
		vi.resetAllMocks();
	});

	it('redirects unauthenticated callers to login', async () => {
		const { event } = updateBetEvent({ bet_id: 'b1', statement: 'Updated?' }, { withSession: false });
		try {
			await actions.updateBet(event);
			expect.unreachable('Expected redirect');
		} catch (err) {
			expect(isRedirect(err)).toBe(true);
		}
		expect(updateBet).not.toHaveBeenCalled();
	});

	it('sends every field when editing an open Bet with no Picks (50.1)', async () => {
		const { event } = updateBetEvent({
			bet_id: 'b1',
			statement: '  Who wins in 90?  ',
			answer_type: 'choice',
			options: ['Home', 'Draw', 'Away'],
			presentation: 'dropdown'
		});
		const result = await actions.updateBet(event);
		expect(updateBet).toHaveBeenCalledExactlyOnceWith(
			'b1',
			{
				answer_type: 'choice',
				statement: 'Who wins in 90?',
				options: ['Home', 'Draw', 'Away'],
				presentation: 'dropdown'
			},
			session.access_token
		);
		expect(result).toEqual({ action: 'updateBet', betId: 'b1', saved: true });
	});

	it('sends only statement and presentation when the Bet has Picks (50.2)', async () => {
		const { event } = updateBetEvent({
			bet_id: 'b1',
			structure_locked: '1',
			statement: 'Clarified statement',
			presentation: 'dropdown'
		});
		const result = await actions.updateBet(event);
		expect(updateBet).toHaveBeenCalledExactlyOnceWith(
			'b1',
			{ statement: 'Clarified statement', presentation: 'dropdown' },
			session.access_token
		);
		expect(result).toEqual({ action: 'updateBet', betId: 'b1', saved: true });
	});

	it('sends only statement when editing a text Bet with Picks', async () => {
		const { event } = updateBetEvent({
			bet_id: 'b2',
			structure_locked: '1',
			statement: 'Exact score?'
		});
		const result = await actions.updateBet(event);
		expect(updateBet).toHaveBeenCalledExactlyOnceWith(
			'b2',
			{ statement: 'Exact score?' },
			session.access_token
		);
		expect(result).toEqual({ action: 'updateBet', betId: 'b2', saved: true });
	});

	it('validates locked Bet edits and rejects empty statement without calling the API', async () => {
		const { event } = updateBetEvent({
			bet_id: 'b1',
			structure_locked: '1',
			statement: '   ',
			presentation: 'dropdown'
		});
		const result = await actions.updateBet(event);
		expect(updateBet).not.toHaveBeenCalled();
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(400);
			expect(result.data).toMatchObject({
				action: 'updateBet',
				betId: 'b1',
				fields: { statement: 'Statement cannot be empty.' }
			});
		}
	});

	it('returns 409 failure when the API refuses the edit', async () => {
		vi.mocked(updateBet).mockRejectedValueOnce(
			new ApiError('Outcomes and answer type cannot be changed once a bet has picks.', 409)
		);
		const { event } = updateBetEvent({
			bet_id: 'b1',
			statement: 'Who wins?',
			answer_type: 'choice',
			options: ['Home', 'Away'],
			presentation: 'radio'
		});
		const result = await actions.updateBet(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(409);
			expect(result.data).toMatchObject({
				action: 'updateBet',
				betId: 'b1',
				error: 'Outcomes and answer type cannot be changed once a bet has picks.'
			});
		}
	});
});

describe('Pool page disableResolveConfirm action', () => {
	beforeEach(() => {
		vi.resetAllMocks();
	});

	it('redirects unauthenticated visitors to login', async () => {
		const { event } = poolActionEvent({ bet_id: 'b1' }, null, 'disableResolveConfirm');
		try {
			await actions.disableResolveConfirm(event);
			expect.unreachable('Expected login redirect');
		} catch (err) {
			expect(isRedirect(err)).toBe(true);
			if (isRedirect(err)) {
				expect(err.status).toBe(303);
				expect(err.location).toBe('/login?redirectTo=%2Fpools%2Fpool-1');
			}
		}
		expect(updateCurrentUser).not.toHaveBeenCalled();
	});

	it('turns confirm_before_resolution off via PATCH /me', async () => {
		vi.mocked(updateCurrentUser).mockResolvedValueOnce({ ...creator, confirm_before_resolution: false });
		const { event } = poolActionEvent({ bet_id: 'b1' }, session, 'disableResolveConfirm');
		const result = await actions.disableResolveConfirm(event);
		expect(updateCurrentUser).toHaveBeenCalledWith({ confirm_before_resolution: false }, session.access_token);
		expect(result).toEqual({ action: 'disableResolveConfirm', betId: 'b1', confirm_before_resolution: false });
	});

	it('returns an action failure when the API rejects or fails', async () => {
		vi.mocked(updateCurrentUser).mockRejectedValueOnce(new ApiError('Backend unavailable.', 502));
		const { event } = poolActionEvent({ bet_id: 'b1' }, session, 'disableResolveConfirm');
		const result = await actions.disableResolveConfirm(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(502);
			expect(result.data).toEqual({
				action: 'disableResolveConfirm',
				betId: 'b1',
				error: 'Backend unavailable.'
			});
		}
	});
});

describe("a Bet's own times (US47)", () => {
	const choice = { statement: 'Who wins?', answer_type: 'choice', options: ['Home', 'Away'], presentation: 'radio' };
	const lock = '2030-06-08T18:00:00.000Z';
	const deadline = '2030-06-08T20:00:00.000Z';

	beforeEach(() => {
		vi.resetAllMocks();
	});

	function addBetEvent(fields: Record<string, string | string[]>) {
		const { event } = updateBetEvent(fields);
		return event as unknown as Parameters<typeof actions.addBet>[0];
	}

	it('adds a Bet with its lock and deadline (47.1)', async () => {
		const result = await actions.addBet(addBetEvent({ ...choice, lock_at: lock, deadline }));
		expect(createBet).toHaveBeenCalledExactlyOnceWith(
			preview.id,
			{ ...choice, lock_at: lock, deadline },
			session.access_token
		);
		expect(result).toEqual({ action: 'addBet', added: true });
	});

	it('adds a Bet with no times when both are empty (47.9)', async () => {
		await actions.addBet(addBetEvent({ ...choice, lock_at: '', deadline: '' }));
		expect(createBet).toHaveBeenCalledExactlyOnceWith(preview.id, choice, session.access_token);
	});

	it('refuses a lock later than the Bet deadline without calling the API (47.2)', async () => {
		const result = await actions.addBet(addBetEvent({ ...choice, lock_at: deadline, deadline: lock }));
		expect(createBet).not.toHaveBeenCalled();
		expect(isActionFailure(result) && result.data).toMatchObject({
			action: 'addBet',
			fields: { lock_at: "Pick lock must be no later than the bet's deadline." },
			values: { lock_at: deadline, deadline: lock }
		});
	});

	it('shows a time the API refuses as an error on that field (47.2)', async () => {
		const message = "Field 'deadline' must be no later than the pool's deadline.";
		vi.mocked(createBet).mockRejectedValueOnce(new ApiError(message, 400));
		const result = await actions.addBet(addBetEvent({ ...choice, deadline }));
		expect(isActionFailure(result) && result.status).toBe(400);
		expect(isActionFailure(result) && result.data).toMatchObject({
			action: 'addBet',
			error: 'Please fix the errors below.',
			fields: { deadline: message },
			values: { deadline }
		});
	});

	it('moves one time and clears the other on a Bet with Picks (47.7)', async () => {
		const { event } = updateBetEvent({
			bet_id: 'b1',
			structure_locked: '1',
			statement: 'Who wins?',
			presentation: 'radio',
			lock_at: '',
			deadline
		});
		const result = await actions.updateBet(event);
		expect(updateBet).toHaveBeenCalledExactlyOnceWith(
			'b1',
			{ statement: 'Who wins?', presentation: 'radio', lock_at: null, deadline },
			session.access_token
		);
		expect(result).toEqual({ action: 'updateBet', betId: 'b1', saved: true });
	});

	it('leaves a time the form did not post untouched', async () => {
		const { event } = updateBetEvent({ bet_id: 'b1', ...choice, lock_at: lock });
		await actions.updateBet(event);
		expect(updateBet).toHaveBeenCalledExactlyOnceWith('b1', { ...choice, lock_at: lock }, session.access_token);
	});

	it('shows an edit the API refuses for a time as an error on that field (47.2)', async () => {
		const message = "Field 'lock_at' must be no later than the bet's deadline.";
		vi.mocked(updateBet).mockRejectedValueOnce(new ApiError(message, 400));
		const { event } = updateBetEvent({ bet_id: 'b1', ...choice, lock_at: lock });
		const result = await actions.updateBet(event);
		expect(isActionFailure(result) && result.data).toMatchObject({
			action: 'updateBet',
			betId: 'b1',
			error: 'Please fix the errors below.',
			fields: { lock_at: message },
			values: { lock_at: lock }
		});
	});

	it('refuses a time without a time zone', async () => {
		const result = await actions.addBet(addBetEvent({ ...choice, deadline: '2030-06-08T20:00' }));
		expect(createBet).not.toHaveBeenCalled();
		expect(isActionFailure(result) && result.data).toMatchObject({
			fields: { deadline: 'Bet deadline must include a time zone.' }
		});
	});
});
