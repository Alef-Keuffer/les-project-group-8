import { isActionFailure, isRedirect, type Cookies } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	ApiError,
	deleteBet,
	getLeaderboard,
	getPool,
	listJoinRequests,
	listPicks,
	revealNow,
	updateCurrentUser,
	updatePool
} from '#lib/server/api.ts';
import type { Pool, PoolPreview } from '#lib/types.ts';
import { actions, load } from './+page.server.ts';

vi.mock(import('#lib/server/api.ts'), async (importOriginal) => ({
	...(await importOriginal()),
	deleteBet: vi.fn(),
	getLeaderboard: vi.fn(),
	getPool: vi.fn(),
	listJoinRequests: vi.fn(),
	listPicks: vi.fn(),
	revealNow: vi.fn(),
	updateCurrentUser: vi.fn(),
	updatePool: vi.fn()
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
		} as unknown as Parameters<typeof actions.updatePool>[0],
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

	it('sends Pick visibility and normalizes a set reveal time (48.1)', async () => {
		vi.mocked(updatePool).mockResolvedValueOnce(fullPool);
		const { event } = poolActionEvent({
			name: 'Derby',
			description: '',
			pick_visibility: 'at_reveal_time',
			reveal_at: '2030-06-08T20:00:00+01:00'
		});
		const result = await actions.updatePool(event);
		expect(updatePool).toHaveBeenCalledWith(
			fullPool.id,
			{
				name: 'Derby',
				description: '',
				listed: false,
				pick_visibility: 'at_reveal_time',
				reveal_at: '2030-06-08T19:00:00.000Z'
			},
			session.access_token
		);
		expect(result).toEqual({ action: 'updatePool', saved: true });
	});

	it('refuses a set reveal time that is missing before calling the API (48.1)', async () => {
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
			expect(result.data).toEqual({
				action: 'updatePool',
				error: 'Please fix the errors below.',
				fields: { reveal_at: 'Choose a reveal time.' },
				values: {
					name: 'Derby',
					description: '',
					listed: false,
					pick_visibility: 'at_reveal_time'
				}
			});
		}
	});

	it('reveals now through the API (48.5)', async () => {
		vi.mocked(revealNow).mockResolvedValueOnce(fullPool);
		const { event } = poolActionEvent({}, session, 'revealNow');
		await expect(actions.revealNow(event)).resolves.toEqual({ action: 'revealNow', saved: true });
		expect(revealNow).toHaveBeenCalledExactlyOnceWith(fullPool.id, session.access_token);
	});

	it('returns the API refusal when Reveal now is not allowed', async () => {
		vi.mocked(revealNow).mockRejectedValueOnce(new ApiError("Only the pool's creator can edit the pool.", 403));
		const { event } = poolActionEvent({}, session, 'revealNow');
		const result = await actions.revealNow(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(403);
			expect(result.data).toEqual({
				action: 'revealNow',
				error: "Only the pool's creator can edit the pool."
			});
		}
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
