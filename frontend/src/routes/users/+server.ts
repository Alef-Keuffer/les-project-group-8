import { json } from '@sveltejs/kit';
import { ApiError, searchUsers } from '#lib/server/api.ts';

/** Browser-facing proxy for the public backend User search, so the browser never calls Flask (US41). */
export async function GET({ url }) {
	const name = url.searchParams.get('name') ?? '';
	try {
		return json(await searchUsers(name));
	} catch (err) {
		if (err instanceof ApiError) {
			return json({ error: err.message }, { status: err.status });
		}
		return json({ error: 'Could not search users.' }, { status: 502 });
	}
}
