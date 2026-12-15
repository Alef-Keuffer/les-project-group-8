import { describe, expect, it } from 'vitest';
import type { PoolSummary } from './types.ts';
import {
	countPoolStatuses,
	filterPoolsByRole,
	filterPoolsByStatus,
	homeHref,
	homeQuery,
	pickFeaturedPool
} from './poolQuery.ts';

const params = (search: string) => new URLSearchParams(search);

const makePool = (overrides: Partial<PoolSummary> & { id: string }): PoolSummary => ({
	name: overrides.id,
	description: '',
	deadline: '2027-01-01T00:00:00Z',
	status: 'OPEN',
	creator: { id: 'ana', name: 'Ana' },
	listed: true,
	membership: 'member',
	bet_count: 1,
	...overrides
});

describe('homeQuery', () => {
	it('opens My Pools with every status and role when logged in', () => {
		expect(homeQuery(params(''), true)).toEqual({ scope: 'mine', status: 'all', role: 'all' });
	});

	it('shows only Explore when logged out, whatever the URL asks', () => {
		expect(homeQuery(params('tab=mine&role=created'), false)).toEqual({ scope: 'explore', status: 'all', role: 'all' });
	});

	it('reads the tab, status and role from the URL', () => {
		expect(homeQuery(params('status=closed&role=joined'), true)).toEqual({ scope: 'mine', status: 'closed', role: 'joined' });
		expect(homeQuery(params('tab=explore&status=open&role=joined'), true)).toEqual({ scope: 'explore', status: 'open', role: 'all' });
	});

	it('falls back to the defaults for values it does not know', () => {
		expect(homeQuery(params('tab=everyone&status=done&role=owner'), true)).toEqual({ scope: 'mine', status: 'all', role: 'all' });
	});
});

describe('homeHref', () => {
	const mine = { scope: 'mine', status: 'open', role: 'created' } as const;

	it('keeps the other choices and leaves defaults out', () => {
		expect(homeHref(mine, { status: 'closed' })).toBe('/?status=closed&role=created');
		expect(homeHref(mine, { status: 'all', role: 'all' })).toBe('/');
	});

	it('drops the role when the tab changes', () => {
		expect(homeHref(mine, { scope: 'explore' })).toBe('/?tab=explore&status=open');
		expect(homeHref({ scope: 'explore', status: 'all', role: 'all' }, { scope: 'mine' })).toBe('/');
	});
});

describe('filterPoolsByRole', () => {
	const pools = [
		makePool({ id: 'created-open', creator: { id: 'ana', name: 'Ana' } }),
		makePool({ id: 'joined-open', creator: { id: 'ben', name: 'Ben' } })
	];

	it('returns all pools for role all or when viewer is unknown', () => {
		expect(filterPoolsByRole(pools, 'all', 'ana').map((p) => p.id)).toEqual(['created-open', 'joined-open']);
		expect(filterPoolsByRole(pools, 'created', null).map((p) => p.id)).toEqual(['created-open', 'joined-open']);
	});

	it('separates pools created by the viewer from joined pools', () => {
		expect(filterPoolsByRole(pools, 'created', 'ana').map((p) => p.id)).toEqual(['created-open']);
		expect(filterPoolsByRole(pools, 'joined', 'ana').map((p) => p.id)).toEqual(['joined-open']);
	});
});

describe('filterPoolsByStatus', () => {
	const pools = [
		makePool({ id: 'open-1', status: 'OPEN' }),
		makePool({ id: 'locked-1', status: 'LOCKED' }),
		makePool({ id: 'closed-1', status: 'CLOSED' }),
		makePool({ id: 'resolved-1', status: 'RESOLVED' })
	];

	it('filters pools by open (including locked), closed (including resolved), or all (46.9, 54.5)', () => {
		expect(filterPoolsByStatus(pools, 'all').map((p) => p.id)).toEqual(['open-1', 'locked-1', 'closed-1', 'resolved-1']);
		expect(filterPoolsByStatus(pools, 'open').map((p) => p.id)).toEqual(['open-1', 'locked-1']);
		expect(filterPoolsByStatus(pools, 'closed').map((p) => p.id)).toEqual(['closed-1', 'resolved-1']);
	});
});

describe('countPoolStatuses', () => {
	it('counts open (including locked), closed (including resolved), and total pools (46.9, 54.5)', () => {
		const pools = [
			makePool({ id: 'o1', status: 'OPEN' }),
			makePool({ id: 'l1', status: 'LOCKED' }),
			makePool({ id: 'c1', status: 'CLOSED' }),
			makePool({ id: 'r1', status: 'RESOLVED' }),
			makePool({ id: 'o2', status: 'OPEN' })
		];
		expect(countPoolStatuses(pools)).toEqual({ open: 3, closed: 2, all: 5 });
		expect(countPoolStatuses([])).toEqual({ open: 0, closed: 0, all: 0 });
	});
});

describe('pickFeaturedPool', () => {
	it('picks the open or locked pool with the soonest deadline and skips resolved pools', () => {
		const pools = [
			makePool({ id: 'closed-soon', status: 'CLOSED', deadline: '2026-01-01T00:00:00Z' }),
			makePool({ id: 'resolved-soon', status: 'RESOLVED', deadline: '2026-02-01T00:00:00Z' }),
			makePool({ id: 'open-later', status: 'OPEN', deadline: '2027-06-01T00:00:00Z' }),
			makePool({ id: 'locked-sooner', status: 'LOCKED', deadline: '2027-02-01T00:00:00Z' })
		];
		expect(pickFeaturedPool(pools)?.id).toBe('locked-sooner');
	});

	it('falls back to the first pool when none are open, or null when empty', () => {
		const closed = [
			makePool({ id: 'closed-1', status: 'CLOSED' }),
			makePool({ id: 'closed-2', status: 'CLOSED' })
		];
		expect(pickFeaturedPool(closed)?.id).toBe('closed-1');
		expect(pickFeaturedPool([])).toBeNull();
	});
});
