import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PoolSummary, UserSummary } from '#lib/types.ts';

const { ApiError, listPools } = vi.hoisted(() => {
	class ApiError extends Error {
		status: number;

		constructor(message: string, status: number) {
			super(message);
			this.name = 'ApiError';
			this.status = status;
		}
	}
	return { ApiError, listPools: vi.fn() };
});

vi.mock('#lib/server/api.ts', () => ({
	ApiError,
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
		expect(listPools).toHaveBeenCalledWith(
			{ scope: 'mine', name: '', regex: false, creator: '', member: '' },
			'tok'
		);
		expect(result.pools).toEqual(samplePools);
		expect(result.hasUser).toBe(true);
		expect(result.featuredPool?.id).toBe('pool-open-sooner');
		expect(result.loadError).toBeNull();
		expect(result.searchError).toBeNull();
	});

	it('makes a single Pools-list request for Explore when logged out or on explore tab', async () => {
		const loggedOut = await loadHome('?status=closed', null);

		expect(listPools).toHaveBeenCalledTimes(1);
		expect(listPools).toHaveBeenLastCalledWith({ scope: 'explore', name: '', regex: false, creator: '', member: '' }, undefined);
		expect(loggedOut.hasUser).toBe(false);

		vi.clearAllMocks();
		const exploreTab = await loadHome('?tab=explore&status=open', { access_token: 'tok' });
		expect(listPools).toHaveBeenCalledTimes(1);
		expect(listPools).toHaveBeenLastCalledWith({ scope: 'explore', name: '', regex: false, creator: '', member: '' }, 'tok');
		expect(exploreTab.hasUser).toBe(true);
	});

	it('passes the name search and regex flag to the list request', async () => {
		const result = await loadHome('?name=%5Eworld&regex=true', { access_token: 'tok' });

		expect(listPools).toHaveBeenCalledWith(
			{ scope: 'mine', name: '^world', regex: true, creator: '', member: '' },
			'tok'
		);
		expect(result.pools).toEqual(samplePools);
		expect(result.searchError).toBeNull();
	});

	it('passes a valid Creator filter to the list request', async () => {
		const creator = '3f9a1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
		await loadHome(`?creator=${creator}&creatorName=Ana`, { access_token: 'tok' });

		expect(listPools).toHaveBeenCalledWith(
			{ scope: 'mine', name: '', regex: false, creator, member: '' },
			'tok'
		);
	});

	it('passes a valid Member filter to the list request, alongside the Creator filter', async () => {
		const creator = '3f9a1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
		const member = '9b8c7d6e-1f2a-4b3c-9d8e-7f6a5b4c3d2e';
		await loadHome(`?creator=${creator}&creatorName=Ana&member=${member}&memberName=Ben`, {
			access_token: 'tok'
		});

		expect(listPools).toHaveBeenCalledWith(
			{ scope: 'mine', name: '', regex: false, creator, member },
			'tok'
		);
	});

	it('ignores a malformed Member id in the URL', async () => {
		await loadHome('?member=not-a-uuid&memberName=Ben', { access_token: 'tok' });

		expect(listPools).toHaveBeenCalledWith(
			{ scope: 'mine', name: '', regex: false, creator: '', member: '' },
			'tok'
		);
	});

	it('reports a refused search under the box, without a page error or featured Pool', async () => {
		listPools.mockRejectedValueOnce(new ApiError('Invalid search pattern', 400));

		const result = await loadHome('?name=%28&regex=true', { access_token: 'tok' });

		expect(result.pools).toEqual([]);
		expect(result.searchError).toBe('Invalid search pattern');
		expect(result.loadError).toBeNull();
		expect(result.featuredPool).toBeNull();
	});

	it('reports loadError and clears featuredPool when the API fails', async () => {
		listPools.mockRejectedValueOnce(new Error('Backend down'));

		const result = await loadHome('', { access_token: 'tok' });

		expect(result.pools).toEqual([]);
		expect(result.loadError).toBe('Backend down');
		expect(result.searchError).toBeNull();
		expect(result.featuredPool).toBeNull();
	});
});
