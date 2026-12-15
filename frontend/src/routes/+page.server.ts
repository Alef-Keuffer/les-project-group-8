import { listPools } from '#lib/server/api.ts';
import { homeQuery, pickFeaturedPool } from '#lib/poolQuery.ts';
import type { PoolSummary } from '#lib/types.ts';

export async function load({ url, locals, parent }) {
	const { user } = await parent();
	// My Pools needs a User; a session without one sees Explore, like a logged-out visitor.
	const hasUser = user !== null;
	const { scope } = homeQuery(url.searchParams, hasUser);
	const token = hasUser ? locals.session?.access_token : undefined;

	let pools: PoolSummary[] = [];
	let loadError: string | null = null;

	try {
		pools = await listPools({ scope, status: 'all', role: 'all' }, token);
	} catch (error) {
		loadError = error instanceof Error ? error.message : 'Could not load pools.';
	}

	const featuredPool = loadError ? null : pickFeaturedPool(pools);

	return { pools, hasUser, loadError, featuredPool };
}
