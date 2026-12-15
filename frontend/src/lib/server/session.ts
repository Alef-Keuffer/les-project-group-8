import { redirect, type Cookies } from '@sveltejs/kit';

/** Remembers that a recovery session already saved a new password, so revisiting /reset-password shows no form. */
export const RESET_DONE_COOKIE = 'les-reset-done';

/** Logs this browser out: ends its Supabase session and clears the session cookies. */
export async function endSession(locals: App.Locals, cookies: Cookies): Promise<void> {
	// 'local' ends only this browser's session.
	const { error } = await locals.supabase.auth.signOut({ scope: 'local' });
	if (error) {
		// supabase-js keeps the cookies when it can't load the session (e.g. an expired
		// access token and Supabase unreachable for the renewal), so clear them here.
		clearSessionCookies(cookies);
	}
	locals.session = null;
	locals.recovery = false;
	locals.sessionId = null;
}

/** Deletes the session cookies without telling Supabase, e.g. when they hold a forged token. */
export function clearSessionCookies(cookies: Cookies): void {
	for (const { name } of cookies.getAll()) {
		if (name.startsWith('sb-')) cookies.delete(name, { path: '/' });
	}
}

/** True only when this request holds a password-recovery session that hasn't already saved a new password. */
export function canResetPassword(locals: App.Locals, cookies: Cookies): boolean {
	if (!locals.session || !locals.recovery) return false;
	if (locals.sessionId && cookies.get(RESET_DONE_COOKIE) === locals.sessionId) return false;
	return true;
}

/** For /login, /signup and /forgot-password: an already logged-in visitor goes home instead of starting a second session. */
export function redirectIfLoggedIn(locals: App.Locals): void {
	if (locals.session) redirect(303, '/');
}

/** A failed Supabase Auth call: the visitor's fault (400) or Supabase's (502). */
export function authFailureStatus(error: { status?: number }): 400 | 502 {
	return error.status && error.status < 500 ? 400 : 502;
}
