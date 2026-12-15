import type { PlayedPool } from './types.ts';

// A User's Record page (US34). Its filter lives in the URL, so the view survives a reload.

export type RecordFilter = 'all' | 'listed' | 'together';

const FILTERS: RecordFilter[] = ['all', 'listed', 'together'];

/** The filter the URL asks for, or every Pool for a value it does not know. */
export function recordFilter(params: URLSearchParams): RecordFilter {
	const asked = params.get('show') as RecordFilter;
	return FILTERS.includes(asked) ? asked : 'all';
}

/** The played Pools a filter keeps: the listed ones, or the ones the viewer played too. */
export function filterPools(pools: PlayedPool[], filter: RecordFilter): PlayedPool[] {
	if (filter === 'listed') return pools.filter((pool) => pool.listed);
	if (filter === 'together') return pools.filter((pool) => pool.viewer_played);
	return pools;
}

/** A User's Record page, over every Pool the filter keeps; every link to a User leads here. */
export function recordHref(userId: string, filter: RecordFilter = 'all'): string {
	const path = `/record/${encodeURIComponent(userId)}`;
	return filter === 'all' ? path : `${path}?show=${filter}`;
}
