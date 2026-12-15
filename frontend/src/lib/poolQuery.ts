import type { PoolQuery, PoolRoleFilter, PoolScope, PoolStatusFilter, PoolSummary } from './types.ts';

// Home's tabs and filters live in the URL, so the view survives a reload (US39).

const SCOPES: PoolScope[] = ['mine', 'explore'];
const STATUSES: PoolStatusFilter[] = ['all', 'open', 'closed'];
const ROLES: PoolRoleFilter[] = ['all', 'created', 'joined'];

const pick = <T extends string>(raw: string | null, allowed: T[], fallback: T): T =>
	allowed.includes(raw as T) ? (raw as T) : fallback;

/** The query home's URL asks for: My Pools by default when logged in, only Explore when logged out. */
export function homeQuery(params: Pick<URLSearchParams, 'get'>, loggedIn: boolean): PoolQuery {
	const scope = loggedIn ? pick(params.get('tab'), SCOPES, 'mine') : 'explore';
	return {
		scope,
		status: pick(params.get('status'), STATUSES, 'all'),
		role: scope === 'mine' ? pick(params.get('role'), ROLES, 'all') : 'all'
	};
}

/** Home's URL for `query` with `change` applied, leaving defaults out. A new tab starts with every role. */
export function homeHref(query: PoolQuery, change: Partial<PoolQuery>): string {
	const next = { ...query, ...change };
	if (change.scope && change.scope !== query.scope) next.role = 'all';
	const params = new URLSearchParams();
	if (next.scope === 'explore') params.set('tab', 'explore');
	if (next.status !== 'all') params.set('status', next.status);
	if (next.scope === 'mine' && next.role !== 'all') params.set('role', next.role);
	return params.size ? `/?${params}` : '/';
}

/** Filter a scope's Pools by whether the viewer created or joined them. */
export function filterPoolsByRole(
	pools: PoolSummary[],
	role: PoolRoleFilter,
	viewerId: string | null
): PoolSummary[] {
	if (role === 'all' || !viewerId) return pools;
	return pools.filter((pool) => (pool.creator.id === viewerId) === (role === 'created'));
}

const isOpenStatus = (status: PoolSummary['status']): boolean => status === 'OPEN' || status === 'LOCKED';

/** Filter a list of Pools by Open (including Locked), Closed (including Resolved), or All status (US39, US46, US54). */
export function filterPoolsByStatus(pools: PoolSummary[], status: PoolStatusFilter): PoolSummary[] {
	if (status === 'all') return pools;
	return pools.filter((pool) => isOpenStatus(pool.status) === (status === 'open'));
}

/** Counts for the Open, Closed, and All status chips. Locked counts as Open; Resolved counts as Closed (US46, US54). */
export function countPoolStatuses(pools: PoolSummary[]): { open: number; closed: number; all: number } {
	const open = pools.filter((pool) => isOpenStatus(pool.status)).length;
	return { open, closed: pools.length - open, all: pools.length };
}

/** Pick the Hero featured Pool: the soonest-closing open (or locked) Pool, falling back to the first Pool. */
export function pickFeaturedPool(pools: PoolSummary[]): PoolSummary | null {
	const open = pools
		.filter((pool) => isOpenStatus(pool.status))
		.sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime());
	return open[0] ?? pools[0] ?? null;
}
