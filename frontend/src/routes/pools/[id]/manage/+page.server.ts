import { error, redirect } from '@sveltejs/kit';
import { loginPath } from '#lib/redirect.ts';
import { ApiError, getPool } from '#lib/server/api.ts';
import { managePoolActions, poolPath } from '#lib/server/pool-actions.ts';
import { endSession } from '#lib/server/session.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const { cookies, locals, parent, params, url } = event;
	if (!locals.session) redirect(303, loginPath(url));

	const { user } = await parent();
	if (!locals.session) redirect(303, loginPath(url));

	let pool;
	try {
		pool = await getPool(params.id, locals.session.access_token);
	} catch (err) {
		if (err instanceof ApiError && err.status === 401) {
			await endSession(locals, cookies);
			redirect(303, loginPath(url));
		}
		if (err instanceof ApiError && err.status === 404) error(404, 'Pool not found');
		return { pool: null, loadError: err instanceof Error ? err.message : 'Could not load the pool.' };
	}

	if (pool.view === 'preview' || user?.id !== pool.creator.id) redirect(303, poolPath(event));
	return { pool, loadError: null };
};

export const actions = managePoolActions;
