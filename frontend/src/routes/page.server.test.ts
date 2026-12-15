import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PoolSummary, UserSummary } from '#lib/types.ts';

const { listPools } = vi.hoisted(() => ({
	listPools: vi.fn()
}));

vi.mock('#lib/server/api.ts', () => ({
	listPools
}));

import { load } from './+page.server.ts';

const ana: UserSummary = { id: 'user-ana', name: 'Ana' };
const ben: UserSummary = { id: 'user-ben', name: 'Ben' };

const samplePools: PoolSummary[] = [
	{
		id: 'pool-open-later',
		name: 'Open later',
		description: '',
		deadline: '2027-06-01T00:00:00Z',
		status: 'OPEN',
		creator: ana,
		listed: true,
		membership: 'member',
		bet_count: 2
	},
	{
		id: 'pool-closed',
		name: 'Closed pool',
		description: '',
		deadline: '2025-01-01T00:00:00Z',
		status: 'CLOSED',
		creator: ana,
		listed: false,
		membership: 'member',
		bet_count: 1
	},
	{
		id: 'pool-open-sooner',
		name: 'Open sooner',
		description: '',
		deadline: '2027-02-01T00:00:00Z',
		status: 'OPEN',
		creator: ben,
		listed: false,
		membership: 'member',
		bet_count: 3
	}
];

function loadHome(
	search: string,
	session: { access_token: string } | null,
	user: UserSummary | null = session ? ana : null
) {
	const event = {
		url: new URL(`https://bets.example/${search}`),
		locals: { session } as unknown as App.Locals,
		parent: async () => ({ user, loggedIn: session !== null })
	} as unknown as Parameters<typeof load>[0];
	return load(event);
}

describe('home load', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		listPools.mockResolvedValue(samplePools);
	});

	it('makes a single Pools-list request for My Pools even when status and role filters are set', async () => {
		const result = await loadHome('?status=open&role=created', { access_token: 'tok' });

		expect(listPools).toHaveBeenCalledTimes(1);
		expect(listPools).toHaveBeenCalledWith({ scope: 'mine', status: 'all', role: 'all' }, 'tok');
		expect(result.pools).toEqual(samplePools);
		expect(result.hasUser).toBe(true);
		expect(result.featuredPool?.id).toBe('pool-open-sooner');
		expect(result.loadError).toBeNull();
	});

	it('makes a single Pools-list request for Explore when logged out or on explore tab', async () => {
		const loggedOut = await loadHome('?status=closed', null);

		expect(listPools).toHaveBeenCalledTimes(1);
		expect(listPools).toHaveBeenLastCalledWith(
			{ scope: 'explore', status: 'all', role: 'all' },
			undefined
		);
		expect(loggedOut.hasUser).toBe(false);

		vi.clearAllMocks();
		const exploreTab = await loadHome('?tab=explore&status=open', { access_token: 'tok' });
		expect(listPools).toHaveBeenCalledTimes(1);
		expect(listPools).toHaveBeenLastCalledWith({ scope: 'explore', status: 'all', role: 'all' }, 'tok');
		expect(exploreTab.hasUser).toBe(true);
	});

	it('reports loadError and clears featuredPool when the API fails', async () => {
		listPools.mockRejectedValueOnce(new Error('Backend down'));

		const result = await loadHome('', { access_token: 'tok' });

		expect(result.pools).toEqual([]);
		expect(result.loadError).toBe('Backend down');
		expect(result.featuredPool).toBeNull();
	});
});
