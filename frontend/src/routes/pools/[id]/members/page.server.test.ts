import { isActionFailure, isRedirect, type Cookies } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FormerMember, JoinRequest, Pool, PoolPreview, UserSummary } from '#lib/types.ts';

const {
	getPool,
	listJoinRequests,
	listFormerMembers,
	approveJoinRequest,
	approveAllJoinRequests,
	rejectJoinRequest,
	removeMember,
	deleteFormerMemberPicks,
	endSession,
	MockApiError
} = vi.hoisted(() => {
	class MockApiError extends Error {
		status: number;

		constructor(message: string, status: number) {
			super(message);
			this.name = 'ApiError';
			this.status = status;
		}
	}

	return {
		getPool: vi.fn(),
		listJoinRequests: vi.fn(),
		listFormerMembers: vi.fn(),
		approveJoinRequest: vi.fn(),
		approveAllJoinRequests: vi.fn(),
		rejectJoinRequest: vi.fn(),
		removeMember: vi.fn(),
		deleteFormerMemberPicks: vi.fn(),
		endSession: vi.fn(),
		MockApiError
	};
});

vi.mock('#lib/server/api.ts', () => ({
	ApiError: MockApiError,
	getPool,
	listJoinRequests,
	listFormerMembers,
	approveJoinRequest,
	approveAllJoinRequests,
	rejectJoinRequest,
	removeMember,
	deleteFormerMemberPicks
}));

vi.mock('#lib/server/session.ts', () => ({
	endSession
}));

import { actions, load } from './+page.server.ts';

const creator: UserSummary = { id: 'user-1', name: 'Ana' };
const member: UserSummary = { id: 'user-2', name: 'Bruno' };

const fullPool: Pool = {
	view: 'full',
	id: 'pool-1',
	name: 'Champions League Final',
	description: '',
	deadline: '2030-06-15T12:30:00Z',
	lock_at: null,
	pick_visibility: 'at_bet_deadline',
	reveal_at: null,
	status: 'OPEN',
	creator,
	decider: creator,
	bets: [],
	created_at: '2026-01-01T00:00:00Z',
	listed: true,
	membership: 'member',
	members: [creator, member]
};

const previewPool: PoolPreview = {
	view: 'preview',
	id: 'pool-1',
	name: 'Secret derby',
	description: '',
	deadline: '2030-06-15T12:30:00Z',
	status: 'OPEN',
	creator,
	listed: false,
	membership: 'none'
};

function loadMembers(
	session: { access_token: string } | null,
	user: UserSummary | null
): { locals: App.Locals; cookies: Cookies; run: () => ReturnType<typeof load> } {
	const locals = { session } as unknown as App.Locals;
	const cookies = { getAll: vi.fn(), delete: vi.fn() } as unknown as Cookies;
	const event = {
		params: { id: 'pool-1' },
		url: new URL('https://bets.example/pools/pool-1/members'),
		locals,
		cookies,
		parent: async () => ({ user, loggedIn: session !== null })
	} as unknown as Parameters<typeof load>[0];
	return { locals, cookies, run: () => load(event) };
}

async function expectRedirect(promise: Promise<unknown>, location: string): Promise<void> {
	try {
		await promise;
		expect.unreachable(`Expected redirect to ${location}`);
	} catch (err) {
		expect(isRedirect(err)).toBe(true);
		if (isRedirect(err)) {
			expect(err.status).toBe(303);
			expect(err.location).toBe(location);
		}
	}
}

describe('pools/[id]/members load', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('ends the session and redirects to login when listJoinRequests returns 401', async () => {
		getPool.mockResolvedValueOnce(fullPool);
		listJoinRequests.mockRejectedValueOnce(new MockApiError('Your session expired.', 401));
		listFormerMembers.mockResolvedValueOnce([]);
		const { locals, cookies, run } = loadMembers({ access_token: 'expired-token' }, creator);

		await expectRedirect(run(), '/login?redirectTo=%2Fpools%2Fpool-1%2Fmembers');

		expect(endSession).toHaveBeenCalledTimes(1);
		expect(endSession).toHaveBeenCalledWith(locals, cookies);
	});

	it('ends the session and redirects to login when listFormerMembers returns 401', async () => {
		getPool.mockResolvedValueOnce(fullPool);
		listJoinRequests.mockResolvedValueOnce([]);
		listFormerMembers.mockRejectedValueOnce(new MockApiError('Your session expired.', 401));
		const { locals, cookies, run } = loadMembers({ access_token: 'expired-token' }, creator);

		await expectRedirect(run(), '/login?redirectTo=%2Fpools%2Fpool-1%2Fmembers');

		expect(endSession).toHaveBeenCalledTimes(1);
		expect(endSession).toHaveBeenCalledWith(locals, cookies);
	});

	it('ends the session and redirects to login when getPool returns 401', async () => {
		getPool.mockRejectedValueOnce(new MockApiError('Your session expired.', 401));
		const { locals, cookies, run } = loadMembers({ access_token: 'expired-token' }, creator);

		await expectRedirect(run(), '/login?redirectTo=%2Fpools%2Fpool-1%2Fmembers');

		expect(endSession).toHaveBeenCalledTimes(1);
		expect(endSession).toHaveBeenCalledWith(locals, cookies);
		expect(listJoinRequests).not.toHaveBeenCalled();
	});

	it('preserves the session and sets manageError for non-401 creator load errors', async () => {
		getPool.mockResolvedValueOnce(fullPool);
		listJoinRequests.mockRejectedValueOnce(new MockApiError('Backend unavailable.', 503));
		listFormerMembers.mockResolvedValueOnce([]);
		const { run } = loadMembers({ access_token: 'valid-token' }, creator);

		const result = await run();

		expect(endSession).not.toHaveBeenCalled();
		expect(result).toEqual({
			pool: fullPool,
			isCreator: true,
			joinRequests: [],
			formerMembers: [],
			manageError: 'Backend unavailable.',
			loadError: null
		});
	});

	it('returns join requests and former members for the creator', async () => {
		const joinRequests: JoinRequest[] = [{ user: { id: 'user-3', name: 'Carla' }, created_at: '2026-01-02T00:00:00Z' }];
		const formerMembers: FormerMember[] = [{ user: { id: 'user-4', name: 'Dan' }, picks: 2 }];
		getPool.mockResolvedValueOnce(fullPool);
		listJoinRequests.mockResolvedValueOnce(joinRequests);
		listFormerMembers.mockResolvedValueOnce(formerMembers);
		const { run } = loadMembers({ access_token: 'valid-token' }, creator);

		const result = await run();

		expect(result).toEqual({
			pool: fullPool,
			isCreator: true,
			joinRequests,
			formerMembers,
			manageError: null,
			loadError: null
		});
	});

	it('redirects preview viewers back to the pool page', async () => {
		getPool.mockResolvedValueOnce(previewPool);
		const { run } = loadMembers(null, null);

		await expectRedirect(run(), '/pools/pool-1');
	});

	it('skips creator management endpoints for non-creator readers', async () => {
		getPool.mockResolvedValueOnce(fullPool);
		const { run } = loadMembers({ access_token: 'member-token' }, member);

		const result = await run();

		expect(listJoinRequests).not.toHaveBeenCalled();
		expect(listFormerMembers).not.toHaveBeenCalled();
		expect(result).toEqual({
			pool: fullPool,
			isCreator: false,
			joinRequests: [],
			formerMembers: [],
			manageError: null,
			loadError: null
		});
	});
});

function approveAllEvent(session: { access_token: string } | null) {
	const locals = { session } as unknown as App.Locals;
	const cookies = { getAll: vi.fn(), delete: vi.fn() } as unknown as Cookies;
	const event = {
		params: { id: 'pool-1' },
		url: new URL('https://bets.example/pools/pool-1/members?/approveAll'),
		locals,
		cookies
	} as unknown as Parameters<typeof actions.approveAll>[0];
	return { locals, cookies, run: () => actions.approveAll(event) };
}

describe('pools/[id]/members approveAll action', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('approves all pending join requests and returns done', async () => {
		approveAllJoinRequests.mockResolvedValueOnce([]);
		const { run } = approveAllEvent({ access_token: 'valid-token' });

		const result = await run();

		expect(approveAllJoinRequests).toHaveBeenCalledExactlyOnceWith('pool-1', 'valid-token');
		expect(result).toEqual({ action: 'approveAll', done: true });
	});

	it('returns the API refusal status and message after the lock or for a non-creator', async () => {
		approveAllJoinRequests.mockRejectedValueOnce(new MockApiError('Join requests are closed for this pool.', 409));
		const { run } = approveAllEvent({ access_token: 'valid-token' });

		const result = await run();

		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(409);
			expect(result.data).toEqual({ action: 'approveAll', error: 'Join requests are closed for this pool.' });
		}
	});

	it('redirects to login when logged out', async () => {
		const { run } = approveAllEvent(null);
		await expectRedirect(run(), '/login?redirectTo=%2Fpools%2Fpool-1%2Fmembers');
		expect(approveAllJoinRequests).not.toHaveBeenCalled();
	});

	it('ends the session and redirects to login on 401', async () => {
		approveAllJoinRequests.mockRejectedValueOnce(new MockApiError('Your session expired.', 401));
		const { locals, cookies, run } = approveAllEvent({ access_token: 'expired-token' });

		await expectRedirect(run(), '/login?redirectTo=%2Fpools%2Fpool-1%2Fmembers');
		expect(endSession).toHaveBeenCalledExactlyOnceWith(locals, cookies);
	});
});
