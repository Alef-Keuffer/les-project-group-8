import { ApiError, listPools } from '#lib/server/api.ts';
import { homeQuery, pickFeaturedPool } from '#lib/poolQuery.ts';
import type { PoolSummary } from '#lib/types.ts';

export async function load({ url, locals, parent }) {
	const { user } = await parent();
	// My Pools needs a User; a session without one sees Explore, like a logged-out visitor.
	const hasUser = user !== null;
	const query = homeQuery(url.searchParams, hasUser);
	const token = hasUser ? locals.session?.access_token : undefined;

	let pools: PoolSummary[] = [];
	let loadError: string | null = null;
	let searchError: string | null = null;

	try {
		pools = await listPools(
			{ scope: query.scope, name: query.name, regex: query.regex, creator: query.creator, member: query.member },
			token
		);
	} catch (error) {
		// A refused search (bad pattern or too long) belongs under the search box, not as a page error.
		if (error instanceof ApiError && error.status === 400) {
			searchError = error.message;
		} else {
			loadError = error instanceof Error ? error.message : 'Could not load pools.';
		}
	}

	const featuredPool = loadError || searchError ? null : pickFeaturedPool(pools);

	return { pools, hasUser, loadError, searchError, featuredPool };
}
