import { describe, expect, it, vi } from 'vitest';
import { ApiError, getPool } from '#lib/server/api.ts';
import { load } from './+page.server.ts';

vi.mock('#lib/server/api.ts', async (importOriginal) => ({
	...await importOriginal<typeof import('#lib/server/api.ts')>(),
	getPool: vi.fn()
}));

const creator = { id: 'creator', name: 'Ana' };
const url = new URL('https://bets.example/pools/pool-1/manage');

function eventFor(user = creator) {
	const locals = { session: { access_token: 'token' } } as App.Locals;
	const parent = vi.fn(async () => ({ user, loggedIn: true }));
	const event = { url, locals, parent, params: { id: 'pool-1' } } as unknown as Parameters<typeof load>[0];
	return { event, locals, parent };
}

describe('Manage pool page', () => {
	it('redirects to login if the parent discarded an expired session', async () => {
		const { event, locals, parent } = eventFor();
		parent.mockImplementationOnce(async () => {
			locals.session = null;
			return { user: creator, loggedIn: false };
		});

		await expect(load(event)).rejects.toMatchObject({
			status: 303,
			location: '/login?redirectTo=%2Fpools%2Fpool-1%2Fmanage'
		});
	});

	it('redirects a reader who is not the Creator to the pool', async () => {
		const { event } = eventFor({ id: 'member', name: 'Ben' });
		vi.mocked(getPool).mockResolvedValueOnce({ view: 'full', creator } as Awaited<ReturnType<typeof getPool>>);

		await expect(load(event)).rejects.toMatchObject({ status: 303, location: '/pools/pool-1' });
	});

	it('preserves a missing pool response', async () => {
		const { event } = eventFor();
		vi.mocked(getPool).mockRejectedValueOnce(new ApiError('Pool not found.', 404));

		await expect(load(event)).rejects.toMatchObject({ status: 404 });
	});
});
