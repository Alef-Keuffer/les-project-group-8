import { error, redirect, type Cookies } from '@sveltejs/kit';
import { loginPath } from '#lib/redirect.ts';
import {
	ApiError,
	approveAllJoinRequests,
	approveJoinRequest,
	deleteFormerMemberPicks,
	getPool,
	listFormerMembers,
	listJoinRequests,
	rejectJoinRequest,
	removeMember
} from '#lib/server/api.ts';
import { membershipAction } from '#lib/server/membership.ts';
import { endSession } from '#lib/server/session.ts';
import { readField } from '#lib/form.ts';
import type { FormerMember, JoinRequest, Pool, PoolView } from '#lib/types.ts';

/**
 * The Members page (US38): every reader of the Pool sees its Members; its Creator also manages
 * Join requests, removals and former Members' Picks (US35). A non-Member of an unlisted Pool is
 * sent back to its join page.
 */
export async function load({ params, locals, cookies, url, parent }) {
	const token = locals.session?.access_token;
	let view: PoolView;
	try {
		view = await getPool(params.id, token);
	} catch (err) {
		await redirectIfUnauthorized(err, locals, cookies, url);
		if (err instanceof ApiError && err.status === 404) {
			error(404, 'Pool not found');
		}
		return { ...nothingToManage, pool: null, loadError: err instanceof Error ? err.message : 'Could not load the members.' };
	}
	if (view.view === 'preview') {
		redirect(303, `/pools/${params.id}`);
	}
	const pool: Pool = view;

	const { user } = await parent();
	if (!token || user?.id !== pool.creator.id) {
		return { ...nothingToManage, pool, loadError: null };
	}
	try {
		const [joinRequests, formerMembers] = await Promise.all([
			listJoinRequests(params.id, token),
			listFormerMembers(params.id, token)
		]);
		return { pool, isCreator: true, joinRequests, formerMembers, manageError: null, loadError: null };
	} catch (err) {
		await redirectIfUnauthorized(err, locals, cookies, url);
		const manageError = err instanceof Error ? err.message : 'Could not load join requests and former members.';
		return { ...nothingToManage, pool, isCreator: true, manageError, loadError: null };
	}
}

async function redirectIfUnauthorized(err: unknown, locals: App.Locals, cookies: Cookies, url: URL): Promise<void> {
	if (err instanceof ApiError && err.status === 401) {
		await endSession(locals, cookies);
		redirect(303, loginPath(url));
	}
}

const nothingToManage = {
	isCreator: false,
	joinRequests: [] as JoinRequest[],
	formerMembers: [] as FormerMember[],
	manageError: null as string | null
};

/** The User a Creator acts on, from the form's hidden field. */
async function requester(request: Request): Promise<string> {
	return readField(await request.formData(), 'user_id').trim();
}

const membersPath = ({ params }: { params: { id: string } }) => `/pools/${params.id}/members`;

export const actions = {
	approve: async (event) => {
		const userId = await requester(event.request);
		return membershipAction('approve', event, membersPath(event), (token) =>
			approveJoinRequest(event.params.id, userId, token)
		);
	},

	approveAll: (event) =>
		membershipAction('approveAll', event, membersPath(event), (token) =>
			approveAllJoinRequests(event.params.id, token)
		),

	reject: async (event) => {
		const userId = await requester(event.request);
		return membershipAction('reject', event, membersPath(event), (token) =>
			rejectJoinRequest(event.params.id, userId, token)
		);
	},

	remove: async (event) => {
		const form = await event.request.formData();
		const userId = readField(form, 'user_id').trim();
		const picks = readField(form, 'picks') === 'delete' ? 'delete' : 'keep';
		return membershipAction('remove', event, membersPath(event), (token) =>
			removeMember(event.params.id, userId, picks, token)
		);
	},

	deletePicks: async (event) => {
		const userId = await requester(event.request);
		return membershipAction('deletePicks', event, membersPath(event), (token) =>
			deleteFormerMemberPicks(event.params.id, userId, token)
		);
	}
};
