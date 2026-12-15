import { fail, redirect, type Cookies } from '@sveltejs/kit';
import { loginPath } from '#lib/redirect.ts';
import { ApiError } from '#lib/server/api.ts';
import { endSession } from '#lib/server/session.ts';

/** Flask's 403 for a token whose Account has no User; other 403s are business rules. */
export const NO_USER = 'No user exists for this account.';

export type MembershipAction =
	| 'join'
	| 'cancelRequest'
	| 'leave'
	| 'approve'
	| 'approveAll'
	| 'reject'
	| 'remove'
	| 'deletePicks';
type ActionEvent = { locals: App.Locals; cookies: Cookies; url: URL };

/**
 * Runs one membership call as the logged-in User and reports its outcome to the page (US35).
 * A logged-out visitor logs in first and comes back to `returnTo`, not to the action's URL.
 */
export async function membershipAction(
	action: MembershipAction,
	{ locals, cookies, url }: ActionEvent,
	returnTo: string,
	call: (accessToken: string) => Promise<unknown>
) {
	const back = new URL(returnTo, url);
	if (!locals.session) {
		redirect(303, loginPath(back));
	}
	try {
		await call(locals.session.access_token);
	} catch (err) {
		if (err instanceof ApiError && err.status === 401) {
			await endSession(locals, cookies);
			redirect(303, loginPath(back));
		}
		if (err instanceof ApiError && err.status === 403 && err.message === NO_USER) {
			redirect(303, '/no-user');
		}
		const status = err instanceof ApiError && [400, 403, 404, 409].includes(err.status) ? err.status : 502;
		return fail(status, { action, error: err instanceof Error ? err.message : 'Something went wrong.' });
	}
	return { action, done: true };
}
