import { fail, redirect } from '@sveltejs/kit';
import { poolFormError, readPoolForm, validatePool } from '#lib/pool.ts';
import { loginPath } from '#lib/redirect.ts';
import { ApiError, createPool } from '#lib/server/api.ts';
import { endSession } from '#lib/server/session.ts';
import type { Pool } from '#lib/types.ts';

export function load({
	locals,
	url
}) {
	if (!locals.session) {
		redirect(303, loginPath(url));
	}
}

export const actions = {
	default: async ({
		request,
		locals,
		cookies,
		url
	}) => {
		if (!locals.session) {
			redirect(303, loginPath(url));
		}

		const values = readPoolForm(await request.formData(), { requireDeadline: true });
		const { errors, input } = validatePool(values);
		if (!input) {
			return fail(400, poolFormError(errors, values));
		}

		let pool: Pool;
		try {
			pool = await createPool(input, locals.session.access_token);
		} catch (err) {
			if (err instanceof ApiError && err.status === 401) {
				await endSession(locals, cookies);
				redirect(303, loginPath(url));
			}
			if (err instanceof ApiError && err.status === 403) {
				redirect(303, '/no-user');
			}
			if (err instanceof ApiError && err.status === 400) {
				return fail(400, { error: err.message, values });
			}
			return fail(502, {
				error: err instanceof Error ? err.message : 'Could not save the pool.',
				values
			});
		}

		redirect(303, `/pools/${pool.id}?created=1`);
	}
};
