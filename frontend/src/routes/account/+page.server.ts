import { fail, redirect } from '@sveltejs/kit';
import { NAME_MAX } from '#lib/account.ts';
import { readField } from '#lib/form.ts';
import { loginPath } from '#lib/redirect.ts';
import { ApiError, updateCurrentUser } from '#lib/server/api.ts';
import { endSession } from '#lib/server/session.ts';
import type { RequestEvent } from './$types';

export function load({ locals, url }) {
	if (!locals.session) {
		redirect(303, loginPath(url));
	}
}

const accountUrl = (url: URL) => new URL('/account', url);

async function handleUpdateError<
	Action extends 'rename' | 'confirmBeforeResolution',
	Extra extends Record<string, unknown>
>(
	err: unknown,
	{ locals, cookies, url }: Pick<RequestEvent, 'locals' | 'cookies' | 'url'>,
	action: Action,
	fallbackError: string,
	extra: Extra
) {
	if (err instanceof ApiError && err.status === 401) {
		await endSession(locals, cookies);
		redirect(303, loginPath(accountUrl(url)));
	}
	if (err instanceof ApiError && err.status === 403) {
		redirect(303, '/no-user');
	}
	if (err instanceof ApiError && err.status === 400) {
		return fail(400, { action, error: err.message, ...extra });
	}
	return fail(502, {
		action,
		error: err instanceof Error ? err.message : fallbackError,
		...extra
	});
}

export const actions = {
	rename: async ({ request, locals, cookies, url }) => {
		if (!locals.session) {
			redirect(303, loginPath(accountUrl(url)));
		}

		const form = await request.formData();
		const name = readField(form, 'name').trim();
		const values = { name };
		if (!name) {
			return fail(400, { action: 'rename' as const, error: 'Name cannot be empty.', values });
		}
		if (name.length > NAME_MAX) {
			return fail(400, {
				action: 'rename' as const,
				error: `Name must be at most ${NAME_MAX} characters.`,
				values
			});
		}

		try {
			await updateCurrentUser({ name }, locals.session.access_token);
		} catch (err) {
			return handleUpdateError(err, { locals, cookies, url }, 'rename', 'Could not save your name.', {
				values
			});
		}

		redirect(303, '/account');
	},

	confirmBeforeResolution: async ({ request, locals, cookies, url }) => {
		if (!locals.session) {
			redirect(303, loginPath(accountUrl(url)));
		}

		const form = await request.formData();
		const confirm_before_resolution = form.has('confirm_before_resolution');

		try {
			await updateCurrentUser({ confirm_before_resolution }, locals.session.access_token);
		} catch (err) {
			return handleUpdateError(
				err,
				{ locals, cookies, url },
				'confirmBeforeResolution',
				'Could not save your setting.',
				{}
			);
		}

		return { action: 'confirmBeforeResolution' as const, saved: true };
	}
};
