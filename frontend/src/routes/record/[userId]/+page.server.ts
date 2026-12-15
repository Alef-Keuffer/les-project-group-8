import { error, type Cookies } from '@sveltejs/kit';
import { filterPools, recordFilter } from '#lib/record.ts';
import { ApiError, getUserRecord, listPlayedPools } from '#lib/server/api.ts';
import { clearSessionCookies } from '#lib/server/session.ts';
import type { PlayedPools, UserRecord } from '#lib/types.ts';

/**
 * Reads as the viewer, so the unlisted Pools they are a Member of count (US37). A token Flask
 * refuses reads logged out instead, so listed Pools still load.
 */
async function asViewer<T>(
	read: (accessToken?: string) => Promise<T>,
	locals: App.Locals,
	cookies: Cookies
): Promise<T> {
	if (locals.session) {
		try {
			return await read(locals.session.access_token);
		} catch (err) {
			if (!(err instanceof ApiError && err.status === 401)) throw err;
			clearSessionCookies(cookies);
			locals.session = null;
		}
	}
	return read();
}

const messageOf = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

export async function load({ params, url, locals, cookies, parent }) {
	const { user: viewer } = await parent();
	let played: PlayedPools | null = null;
	let loadError: string | null = null;

	try {
		played = await asViewer((token) => listPlayedPools(params.userId, token), locals, cookies);
	} catch (err) {
		if (err instanceof ApiError && err.status === 404) error(404, err.message);
		loadError = messageOf(err, 'Could not load the record.');
	}

	// A refused token is cleared above, so this follows the session that survived the read, as the filter does.
	const isOwn = viewer !== null && locals.session !== null && viewer.id === params.userId;
	// The filters compare with the viewer's own Pools, so only another User's Record, read logged in, has them.
	const filter = viewer !== null && locals.session !== null && !isOwn ? recordFilter(url.searchParams) : null;
	const pools = filterPools(played?.pools ?? [], filter ?? 'all');
	// With no Pool in the URL, the Record covers every Pool on offer (34.8).
	const chosen = url.searchParams.getAll('pool');
	const selectedPoolIds = chosen.length > 0 ? chosen : pools.map((pool) => pool.id);

	let record: UserRecord | null = null;
	let recordError: string | null = null;
	if (played && selectedPoolIds.length > 0) {
		try {
			record = await asViewer((token) => getUserRecord(params.userId, selectedPoolIds, token), locals, cookies);
		} catch (err) {
			recordError = messageOf(err, 'Could not load the record.');
		}
	}

	return {
		subject: played?.user ?? null,
		isOwn,
		filter,
		pools,
		selectedPoolIds,
		narrowed: chosen.length > 0,
		record,
		recordError,
		loadError
	};
}
