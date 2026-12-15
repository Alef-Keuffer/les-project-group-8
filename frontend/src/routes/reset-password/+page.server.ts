import { fail, redirect } from '@sveltejs/kit';
import { RESET_WINDOW_SECONDS, validatePassword } from '#lib/account.ts';
import { readField } from '#lib/form.ts';
import { authFailureStatus, canResetPassword, RESET_DONE_COOKIE } from '#lib/server/session.ts';

type FieldErrors = {
	password?: string;
};

function failure(status: number, error: string, fields: FieldErrors = {}) {
	return fail(status, { error, fields });
}

export function load({ locals, cookies }) {
	return {
		canReset: canResetPassword(locals, cookies)
	};
}

export const actions = {
	default: async ({ request, locals, cookies }) => {
		if (!canResetPassword(locals, cookies)) {
			return failure(403, 'Open the reset link from your email to choose a new password.');
		}

		const form = await request.formData();
		// Never echo the password back into the form.
		const password = readField(form, 'password');

		const passwordError = validatePassword(password);
		if (passwordError) {
			return failure(400, 'Please fix the errors below.', { password: passwordError });
		}

		const { error } = await locals.supabase.auth.updateUser({ password });
		if (error) {
			if (error.code === 'weak_password') {
				return failure(400, error.message, { password: error.message });
			}
			return failure(
				authFailureStatus(error),
				error.message || 'Could not update your password.'
			);
		}

		// The password is saved, so this session must not show the form again, whatever happens next.
		if (locals.sessionId) {
			cookies.set(RESET_DONE_COOKIE, locals.sessionId, {
				httpOnly: true,
				path: '/reset-password',
				// Outlives the reset window the session is in, after which the form is gone anyway.
				maxAge: RESET_WINDOW_SECONDS,
				sameSite: 'lax'
			});
		}

		// Sign out the Account's other sessions while keeping this browser logged in (US57, Q6).
		const { error: signOutError } = await locals.supabase.auth.signOut({ scope: 'others' });
		if (signOutError) {
			return failure(
				authFailureStatus(signOutError),
				'Your new password is saved, but your other sessions could not be logged out. Log out on your other devices.'
			);
		}

		redirect(303, '/');
	}
};
