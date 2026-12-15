import type { Cookies } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayedPool, UserRecord, UserSummary } from '#lib/types.ts';

const { listPlayedPools, getUserRecord, clearSessionCookies, MockApiError } = vi.hoisted(() => {
	class MockApiError extends Error {
		status: number;

		constructor(message: string, status: number) {
			super(message);
			this.name = 'ApiError';
			this.status = status;
		}
	}

	return {
		listPlayedPools: vi.fn(),
		getUserRecord: vi.fn(),
		clearSessionCookies: vi.fn(),
		MockApiError
	};
});

vi.mock('#lib/server/api.ts', () => ({
	ApiError: MockApiError,
	listPlayedPools,
	getUserRecord
}));

vi.mock('#lib/server/session.ts', () => ({
	clearSessionCookies
}));

import { load } from './+page.server.ts';

const bruno: UserSummary = { id: 'user-1', name: 'Bruno' };
const carla: UserSummary = { id: 'user-2', name: 'Carla' };
const pool = (id: string, listed: boolean, viewer_played: boolean): PlayedPool => ({ id, name: id, listed, viewer_played });
// Bruno played listed A and B and unlisted U; the viewer played B and U too.
const played = [pool('A', true, false), pool('B', true, true), pool('U', false, true)];

const sampleRecord: UserRecord = {
	user: bruno,
	pools: [{ id: 'A', name: 'A' }],
	wins: 2,
	losses: 1,
	pools_resolved: 1,
	pools_won: 1
};

/** Bruno's Record page, read by `viewer` with `session` (both null when logged out). */
function loadRecord(
	search: string,
	session: { access_token: string } | null,
	viewer: UserSummary | null = session ? carla : null
): { locals: App.Locals; cookies: Cookies; run: () => ReturnType<typeof load> } {
	const locals = { session } as unknown as App.Locals;
	const cookies = { getAll: vi.fn(), delete: vi.fn() } as unknown as Cookies;
	const event = {
		params: { userId: bruno.id },
		url: new URL(`https://bets.example/record/${bruno.id}${search}`),
		locals,
		cookies,
		parent: async () => ({ user: viewer, loggedIn: session !== null })
	} as unknown as Parameters<typeof load>[0];
	return { locals, cookies, run: () => load(event) };
}

describe('record/[userId] load', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		listPlayedPools.mockResolvedValue({ user: bruno, pools: played });
		getUserRecord.mockResolvedValue(sampleRecord);
	});

	it('offers and selects every played Pool when the URL names none, read with the viewer’s token (34.1, 34.8)', async () => {
		const result = await loadRecord('', { access_token: 'token' }).run();

		expect(listPlayedPools).toHaveBeenCalledWith(bruno.id, 'token');
		expect(getUserRecord).toHaveBeenCalledWith(bruno.id, ['A', 'B', 'U'], 'token');
		expect(result).toMatchObject({
			subject: bruno,
			isOwn: false,
			filter: 'all',
			pools: played,
			selectedPoolIds: ['A', 'B', 'U'],
			narrowed: false,
			record: sampleRecord
		});
	});

	it('narrows the offered and selected Pools to the filter in the URL (34.6)', async () => {
		const result = await loadRecord('?show=together', { access_token: 'token' }).run();

		expect(result.filter).toBe('together');
		expect(result.selectedPoolIds).toEqual(['B', 'U']);
		expect(getUserRecord).toHaveBeenCalledWith(bruno.id, ['B', 'U'], 'token');
	});

	it('has no filters on my own Record or when logged out (34.7)', async () => {
		const own = await loadRecord('?show=listed', { access_token: 'token' }, bruno).run();
		const loggedOut = await loadRecord('?show=listed', null).run();

		expect(own).toMatchObject({ isOwn: true, filter: null, selectedPoolIds: ['A', 'B', 'U'] });
		expect(loggedOut).toMatchObject({ isOwn: false, filter: null });
		expect(listPlayedPools).toHaveBeenLastCalledWith(bruno.id, undefined);
	});

	it('keeps the Pools the URL names, as US32 did', async () => {
		const result = await loadRecord('?pool=A&pool=C', null).run();

		expect(result).toMatchObject({ selectedPoolIds: ['A', 'C'], narrowed: true });
		expect(getUserRecord).toHaveBeenCalledWith(bruno.id, ['A', 'C'], undefined);
	});

	it('names a User with no Pools to show, and reads no Record (34.2)', async () => {
		listPlayedPools.mockResolvedValueOnce({ user: bruno, pools: [] });

		const result = await loadRecord('', null).run();

		expect(getUserRecord).not.toHaveBeenCalled();
		expect(result).toMatchObject({ subject: bruno, pools: [], selectedPoolIds: [], record: null, recordError: null });
	});

	it('reports a failed read of the Pools, and a 404 for an unknown User', async () => {
		listPlayedPools.mockRejectedValueOnce(new Error('Service unavailable.'));
		const failed = await loadRecord('', null).run();
		expect(failed).toMatchObject({ subject: null, record: null, loadError: 'Service unavailable.' });
		expect(getUserRecord).not.toHaveBeenCalled();

		listPlayedPools.mockRejectedValueOnce(new MockApiError('User not found.', 404));
		await expect(loadRecord('', null).run()).rejects.toMatchObject({ status: 404 });
	});

	it('clears an expired session and reads logged out instead (401)', async () => {
		listPlayedPools.mockRejectedValueOnce(new MockApiError('Your session expired.', 401));
		const { locals, cookies, run } = loadRecord('', { access_token: 'expired-token' });

		const result = await run();

		expect(clearSessionCookies).toHaveBeenCalledWith(cookies);
		expect(locals.session).toBeNull();
		expect(listPlayedPools).toHaveBeenLastCalledWith(bruno.id, undefined);
		expect(getUserRecord).toHaveBeenCalledWith(bruno.id, ['A', 'B', 'U'], undefined);
		expect(result.filter).toBeNull();
	});

	it('does not treat a refused token as the viewer’s own Record', async () => {
		listPlayedPools.mockRejectedValueOnce(new MockApiError('Your session expired.', 401));
		const { locals, run } = loadRecord('', { access_token: 'expired-token' }, bruno);

		const result = await run();

		expect(locals.session).toBeNull();
		expect(listPlayedPools).toHaveBeenNthCalledWith(1, bruno.id, 'expired-token');
		expect(listPlayedPools).toHaveBeenLastCalledWith(bruno.id, undefined);
		expect(getUserRecord).toHaveBeenCalledWith(bruno.id, ['A', 'B', 'U'], undefined);
		expect(result).toMatchObject({ isOwn: false, filter: null, subject: bruno });
	});

	it('surfaces a refused Record without dropping the session', async () => {
		getUserRecord.mockRejectedValueOnce(new MockApiError('Pool not found.', 404));
		const { locals, run } = loadRecord('?pool=missing', { access_token: 'token' });

		const result = await run();

		expect(getUserRecord).toHaveBeenCalledTimes(1);
		expect(clearSessionCookies).not.toHaveBeenCalled();
		expect(locals.session).not.toBeNull();
		expect(result).toMatchObject({ record: null, recordError: 'Pool not found.' });
	});
});
