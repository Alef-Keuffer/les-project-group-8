import { fail, redirect } from '@sveltejs/kit';
import { NAME_MAX, validatePassword } from '#lib/account.ts';
import { readField } from '#lib/form.ts';
import { authFailureStatus, redirectIfLoggedIn, resendConfirmation } from '#lib/server/session.ts';

type FieldErrors = {
	email?: string;
	password?: string;
	name?: string;
};

type Values = { email: string; name: string };

function failure(status: number, error: string, values: Values, fields: FieldErrors = {}) {
	return fail(status, { error, fields, values });
}

export function load({ locals }) {
	redirectIfLoggedIn(locals);
}

export const actions = {
	signUp: async ({ request, url, locals }) => {
		const form = await request.formData();
		const email = readField(form, 'email').trim();
		const password = readField(form, 'password');
		const name = readField(form, 'name').trim();
		// Never echo the password back into the form.
		const values: Values = { email, name };

		const fields: FieldErrors = {};
		if (!email) {
			fields.email = 'Email cannot be empty.';
		}
		const passwordError = validatePassword(password);
		if (passwordError) {
			fields.password = passwordError;
		}
		if (!name) {
			fields.name = 'Name cannot be empty.';
		} else if (name.length > NAME_MAX) {
			fields.name = `Name must be at most ${NAME_MAX} characters.`;
		}
		if (Object.keys(fields).length > 0) {
			return failure(400, 'Please fix the errors below.', values, fields);
		}

		// The `name` metadata becomes the User's name (trigger in migration 003a).
		const { data, error } = await locals.supabase.auth.signUp({
			email,
			password,
			options: {
				data: { name },
				emailRedirectTo: new URL('/auth/confirm', url.origin).href
			}
		});

		// The same answer for a new address and one that already has an Account (58.2).
		const alreadyExists = error?.code === 'user_already_exists' || error?.code === 'email_exists';
		if (error && !alreadyExists) {
			if (error.code === 'weak_password') {
				return failure(400, error.message, values);
			}
			return failure(
				authFailureStatus(error),
				error.message || 'Could not create the account.',
				values
			);
		}

		// Supabase only logs straight in while "Confirm email" is off in its dashboard (#475).
		if (data.session) redirect(303, '/');

		return { checkInbox: true as const, values };
	},
	resend: resendConfirmation
};
