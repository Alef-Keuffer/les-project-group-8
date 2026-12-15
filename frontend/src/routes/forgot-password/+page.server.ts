import { fail } from '@sveltejs/kit';
import { RESET_SENT_MESSAGE } from '#lib/account.ts';
import { readField } from '#lib/form.ts';
import { redirectIfLoggedIn } from '#lib/server/session.ts';

export function load({ locals }) {
	redirectIfLoggedIn(locals);
}

export const actions = {
	default: async ({ request, locals, url }) => {
		const form = await request.formData();
		const email = readField(form, 'email').trim();
		const values = { email };

		if (!email) {
			return fail(400, { error: 'Enter your email.', values });
		}

		const redirectTo = new URL('/auth/confirm', url.origin).href;
		const { error } = await locals.supabase.auth.resetPasswordForEmail(email, { redirectTo });

		if (error && (!error.status || error.status >= 500)) {
			// Log server/SMTP failures without revealing whether an Account exists (AC 57.2).
			console.error('resetPasswordForEmail failed:', error);
		}

		return { sent: true, message: RESET_SENT_MESSAGE };
	}
};
