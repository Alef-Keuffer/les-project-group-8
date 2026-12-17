import { fail, redirect, type Cookies } from '@sveltejs/kit';
import { poolFormError, readPoolForm, validatePoolUpdate, type PoolFormValues } from '#lib/pool.ts';
import { loginPath } from '#lib/redirect.ts';
import { ApiError, closePicking, deletePool, lockPicks, revealNow, updatePool } from './api.ts';
import { endSession } from './session.ts';

export const poolPath = ({ params }: { params: { id: string } }) => `/pools/${params.id}`;

export type PoolEvent = { params: { id: string }; locals: App.Locals; cookies: Cookies; url: URL; request: Request };

export function requirePoolSession(event: PoolEvent) {
	if (!event.locals.session) {
		redirect(303, loginPath(new URL(event.url.pathname, event.url)));
	}
	return event.locals.session;
}

/** Submits a Creator action and returns an action failure when the API refuses it. */
export async function submitPoolChange<Fields extends { action: string }>(
	event: PoolEvent,
	call: (accessToken: string) => Promise<unknown>,
	fields: Fields,
	fallbackError: string
) {
	const session = requirePoolSession(event);
	const { locals, cookies, url } = event;
	const back = new URL(url.pathname, url);
	try {
		await call(session.access_token);
	} catch (err) {
		if (err instanceof ApiError && err.status === 401) {
			await endSession(locals, cookies);
			redirect(303, loginPath(back));
		}
		if (err instanceof ApiError && err.noUser) {
			redirect(303, '/no-user');
		}
		const status = err instanceof ApiError && [400, 403, 404, 409].includes(err.status) ? err.status : 502;
		return fail(status, {
			...fields,
			error: err instanceof Error ? err.message : fallbackError
		});
	}
}

async function changePool(
	action: 'updatePool' | 'closePicking' | 'lockPicks' | 'revealNow',
	event: PoolEvent,
	call: (accessToken: string) => Promise<unknown>,
	values?: PoolFormValues
) {
	const failure = await submitPoolChange(
		event,
		call,
		{ action, ...(values ? { values } : {}) },
		'Could not change the pool.'
	);
	return failure ?? { action, saved: true };
}

export const managePoolActions = {
	updatePool: async (event: PoolEvent) => {
		requirePoolSession(event);
		const values = readPoolForm(await event.request.formData());
		const { errors, input } = validatePoolUpdate(values);
		if (!input) {
			return fail(400, { action: 'updatePool' as const, ...poolFormError(errors, values) });
		}
		return changePool('updatePool', event, (token) => updatePool(event.params.id, input, token), values);
	},

	closePicking: (event: PoolEvent) => changePool('closePicking', event, (token) => closePicking(event.params.id, token)),

	lockPicks: (event: PoolEvent) => changePool('lockPicks', event, (token) => lockPicks(event.params.id, token)),

	revealNow: (event: PoolEvent) => changePool('revealNow', event, (token) => revealNow(event.params.id, token)),

	deletePool: async (event: PoolEvent) => {
		const failure = await submitPoolChange(
			event,
			(token) => deletePool(event.params.id, token),
			{ action: 'deletePool' as const },
			'Could not delete the pool.'
		);
		if (failure) return failure;
		redirect(303, '/');
	}
};
