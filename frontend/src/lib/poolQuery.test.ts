import { describe, expect, it } from 'vitest';
import type { PoolSummary } from './types.ts';
import {
	countPoolStatuses,
	filterPoolsByRole,
	filterPoolsByStatus,
	homeHref,
	homeQuery,
	openPoolsFirst,
	parseSearchInput,
	pickFeaturedPool,
	searchInputValue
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

const defaults = {
	name: '',
	regex: false,
	creator: '',
	creatorName: '',
	member: '',
	memberName: ''
} as const;

describe('homeQuery', () => {
	it('opens My Pools with every status and role when logged in', () => {
		expect(homeQuery(params(''), true)).toEqual({ scope: 'mine', status: 'all', role: 'all', ...defaults });
	});

	it('shows only Explore when logged out, whatever the URL asks', () => {
		expect(homeQuery(params('tab=mine&role=created'), false)).toEqual({
			scope: 'explore',
			status: 'all',
			role: 'all',
			...defaults
		});
	});

	it('reads the tab, status, role and search from the URL', () => {
		expect(homeQuery(params('status=closed&role=joined'), true)).toEqual({
			scope: 'mine',
			status: 'closed',
			role: 'joined',
			...defaults
		});
		expect(homeQuery(params('tab=explore&status=open&role=joined'), true)).toEqual({
			scope: 'explore',
			status: 'open',
			role: 'all',
			...defaults
		});
		expect(homeQuery(params('name=cup&regex=true'), true)).toEqual({
			scope: 'mine',
			status: 'all',
			role: 'all',
			name: 'cup',
			regex: true,
			creator: '',
			creatorName: '',
			member: '',
			memberName: ''
		});
	});

	it('reads the Creator filter and its label from the URL, ignoring a malformed id', () => {
		const id = '3f9a1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
		expect(homeQuery(params(`creator=${id}&creatorName=alef+%233f9a1`), true)).toEqual({
			scope: 'mine',
			status: 'all',
			role: 'all',
			name: '',
			regex: false,
			creator: id,
			creatorName: 'alef #3f9a1',
			member: '',
			memberName: ''
		});
		expect(homeQuery(params('creator=not-a-uuid&creatorName=Ana'), false)).toEqual({
			scope: 'explore',
			status: 'all',
			role: 'all',
			name: '',
			regex: false,
			creator: '',
			creatorName: '',
			member: '',
			memberName: ''
		});
		expect(homeQuery(params('creatorName=Ana'), false).creatorName).toBe('');
	});

	it('falls back to the defaults for values it does not know', () => {
		expect(homeQuery(params('tab=everyone&status=done&role=owner'), true)).toEqual({
			scope: 'mine',
			status: 'all',
			role: 'all',
			...defaults
		});
		expect(homeQuery(params('regex=yes'), true).regex).toBe(false);
	});
});

describe('homeHref', () => {
	const mine = { scope: 'mine', status: 'open', role: 'created', ...defaults } as const;

	it('keeps the other choices and leaves defaults out', () => {
		expect(homeHref(mine, { status: 'closed' })).toBe('/?status=closed&role=created');
		expect(homeHref(mine, { status: 'all', role: 'all' })).toBe('/');
	});

	it('keeps the name search and regex mode in every link', () => {
		const searched = { ...mine, name: 'cup', regex: true } as const;
		expect(homeHref(searched, { status: 'closed' })).toBe(
			'/?status=closed&role=created&name=cup&regex=true'
		);
		expect(homeHref(searched, { scope: 'explore' })).toBe('/?tab=explore&status=open&name=cup&regex=true');
	});

	it('drops the role when the tab changes', () => {
		expect(homeHref(mine, { scope: 'explore' })).toBe('/?tab=explore&status=open');
		expect(homeHref({ scope: 'explore', status: 'all', role: 'all', ...defaults }, { scope: 'mine' })).toBe('/');
	});

	it('keeps the Creator filter and its label in every link, and drops both when cleared', () => {
		const created = { ...mine, creator: 'u-ana', creatorName: 'Ana Silva' } as const;
		expect(homeHref(created, { status: 'closed' })).toBe(
			'/?status=closed&role=created&creator=u-ana&creatorName=Ana+Silva'
		);
		expect(homeHref(mine, { creator: 'u-ana' })).toBe('/?status=open&role=created&creator=u-ana');
		expect(homeHref(created, { creator: '', creatorName: '' })).toBe('/?status=open&role=created');
	});

	it('keeps the Member filter and its label in every link, alongside the Creator filter', () => {
		const both = {
			...mine,
			creator: 'u-ana',
			creatorName: 'Ana Silva',
			member: 'u-ben',
			memberName: 'Ben Costa'
		} as const;
		expect(homeHref(both, { status: 'closed' })).toBe(
			'/?status=closed&role=created&creator=u-ana&creatorName=Ana+Silva&member=u-ben&memberName=Ben+Costa'
		);
		expect(homeHref(mine, { member: 'u-ben' })).toBe('/?status=open&role=created&member=u-ben');
		expect(homeHref(both, { member: '', memberName: '' })).toBe(
			'/?status=open&role=created&creator=u-ana&creatorName=Ana+Silva'
		);
		expect(homeHref(both, { member: 'u-cleo' })).toBe(
			'/?status=open&role=created&creator=u-ana&creatorName=Ana+Silva&member=u-cleo'
		);
	});
});

describe('slash regex syntax', () => {
	it('treats slash-wrapped input as a case-insensitive regex', () => {
		expect(parseSearchInput('/^world/')).toEqual({ name: '^world', regex: true });
		expect(parseSearchInput('/a.b/')).toEqual({ name: 'a.b', regex: true });
	});

	it('keeps everything else literal, including slashes that are not both ends', () => {
		expect(parseSearchInput('a.b')).toEqual({ name: 'a.b', regex: false });
		expect(parseSearchInput('/world')).toEqual({ name: '/world', regex: false });
		expect(parseSearchInput('world/')).toEqual({ name: 'world/', regex: false });
		expect(parseSearchInput('//')).toEqual({ name: '//', regex: false });
	});

	it('puts the slashes back for the search box', () => {
		expect(searchInputValue({ name: '^world', regex: true })).toBe('/^world/');
		expect(searchInputValue({ name: 'cup', regex: false })).toBe('cup');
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

describe('openPoolsFirst', () => {
	it('puts only Pools accepting Picks first without changing the order within each group', () => {
		const pools = [
			makePool({ id: 'resolved', status: 'RESOLVED' }),
			makePool({ id: 'open-1' }),
			makePool({ id: 'locked', status: 'LOCKED' }),
			makePool({ id: 'open-2' }),
			makePool({ id: 'closed', status: 'CLOSED' })
		];
		expect(openPoolsFirst(pools).map(({ id }) => id)).toEqual(['open-1', 'open-2', 'resolved', 'locked', 'closed']);
		expect(pools[0].id).toBe('resolved');
	});
});
