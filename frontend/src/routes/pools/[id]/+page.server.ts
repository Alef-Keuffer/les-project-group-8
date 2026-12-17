import { error, fail, redirect, type Cookies } from '@sveltejs/kit';
import { readField } from '#lib/form.ts';
import { poolFormError, readPoolForm, validatePoolUpdate, type PoolFormValues } from '#lib/pool.ts';
import { loginPath } from '#lib/redirect.ts';
import {
	ApiError,
	cancelJoinRequest,
	closePicking,
	createBet,
	deleteBet,
	deletePool,
	getLeaderboard,
	getPool,
	leavePool,
	listJoinRequests,
	listPicks,
	lockPicks,
	requestToJoin,
	resolveBet,
	savePick,
	updateBet,
	updateCurrentUser,
	updatePool,
	withdrawPick
} from '#lib/server/api.ts';
import { membershipAction } from '#lib/server/membership.ts';
import { clearSessionCookies, endSession } from '#lib/server/session.ts';
import type { BetPresentation, CreateBetInput, LeaderboardEntry, Judgements, Pick, PickAnswer, PoolView, UpdateBetInput } from '#lib/types.ts';

type BetValues = {
	statement: string;
	answer_type: string;
	options: string[];
	presentation: string;
};

type BetErrors = {
	statement?: string;
	answer_type?: string;
	options?: string;
	presentation?: string;
};

/** Mirrors the API's limits. */
const MAX_ANSWER_LENGTH = 500;
const MAX_STATEMENT_LENGTH = 500;

function validateStatement(statement: string): string | undefined {
	if (!statement) return 'Statement cannot be empty.';
	if (statement.length > MAX_STATEMENT_LENGTH) {
		return `Statement must be at most ${MAX_STATEMENT_LENGTH} characters.`;
	}
	return undefined;
}

function validatePresentation(presentation: string): string | undefined {
	if (presentation !== 'radio' && presentation !== 'dropdown') {
		return 'Choose radio buttons or a dropdown.';
	}
	return undefined;
}

function validateBet(values: BetValues): { fields: BetErrors; input?: CreateBetInput } {
	const fields: BetErrors = {};
	const statementError = validateStatement(values.statement);
	if (statementError) fields.statement = statementError;

	if (values.answer_type !== 'choice' && values.answer_type !== 'text') {
		fields.answer_type = 'Choose multiple choice or free text.';
		return { fields };
	}

	if (values.answer_type === 'text') {
		if (Object.keys(fields).length > 0) {
			return { fields };
		}
		return { fields, input: { answer_type: 'text', statement: values.statement } };
	}

	if (values.options.length < 2 || values.options.length > 10) {
		fields.options = 'Add between 2 and 10 options.';
	} else if (values.options.some((option) => !option)) {
		fields.options = 'Every option needs a label.';
	} else if (values.options.some((option) => option.length > 100)) {
		fields.options = 'Options must be at most 100 characters.';
	} else if (
		new Set(values.options.map((option) => option.toLowerCase())).size !== values.options.length
	) {
		fields.options = 'Options must be different.';
	}

	const presentationError = validatePresentation(values.presentation);
	if (presentationError) fields.presentation = presentationError;

	const presentation: BetPresentation = values.presentation === 'dropdown' ? 'dropdown' : 'radio';
	if (Object.keys(fields).length > 0) {
		return { fields };
	}
	return {
		fields,
		input: { answer_type: 'choice', statement: values.statement, options: values.options, presentation }
	};
}

/** Validates a Bet edit when the Bet already has Picks: only statement and (for choice) presentation change (US50). */
function validateLockedBetUpdate(
	statement: string,
	presentation: string | null
): { fields: BetErrors; input?: UpdateBetInput } {
	const fields: BetErrors = {};
	const statementError = validateStatement(statement);
	if (statementError) fields.statement = statementError;
	if (presentation !== null) {
		const presentationError = validatePresentation(presentation);
		if (presentationError) fields.presentation = presentationError;
	}
	if (Object.keys(fields).length > 0) {
		return { fields };
	}
	const input: UpdateBetInput = { statement };
	if (presentation === 'radio' || presentation === 'dropdown') {
		input.presentation = presentation;
	}
	return { fields, input };
}

/** A choice form sends `outcome_id`; a text form sends `answer_text`. */
function readAnswer(form: FormData): { answer?: PickAnswer; outcomeId: string; answerText: string; error?: string } {
	if (form.has('answer_text')) {
		const answerText = readField(form, 'answer_text').trim();
		if (!answerText) {
			return { outcomeId: '', answerText, error: 'Write an answer before saving.' };
		}
		if (Array.from(answerText).length > MAX_ANSWER_LENGTH) {
			return { outcomeId: '', answerText, error: `Answers must be at most ${MAX_ANSWER_LENGTH} characters.` };
		}
		return { answer: { answer_text: answerText }, outcomeId: '', answerText };
	}
	const outcomeId = readField(form, 'outcome_id').trim();
	if (!outcomeId) {
		return { outcomeId, answerText: '', error: 'Choose an option before saving.' };
	}
	return { answer: { outcome_id: outcomeId }, outcomeId, answerText: '' };
}

function clearLocalSession(locals: App.Locals, cookies: Cookies): void {
	clearSessionCookies(cookies);
	locals.session = null;
}

/** The Pool with the viewer's membership; a token Flask refuses reads it logged out. */
async function readPool(poolId: string, locals: App.Locals, cookies: Cookies): Promise<PoolView> {
	if (locals.session) {
		try {
			return await getPool(poolId, locals.session.access_token);
		} catch (err) {
			if (!(err instanceof ApiError && err.status === 401)) throw err;
			clearLocalSession(locals, cookies);
		}
	}
	return getPool(poolId);
}

async function loadPicks(poolId: string, locals: App.Locals, cookies: Cookies) {
	let picks: Pick[] = [];
	let pickLoadError: string | null = null;
	if (locals.session) {
		try {
			picks = await listPicks(poolId, locals.session.access_token);
		} catch (err) {
			if (err instanceof ApiError && err.status === 401) {
				clearLocalSession(locals, cookies);
			} else if (!(err instanceof ApiError && err.status === 403)) {
				pickLoadError = err instanceof Error ? err.message : 'Could not load picks.';
			}
		}
	}
	return { picks, pickLoadError };
}

function emptyPoolPage(pool: PoolView | null, loadError: string | null = null) {
	return {
		pool,
		picks: [] as Pick[],
		pickLoadError: null,
		leaderboard: [] as LeaderboardEntry[],
		leaderboardLoadError: null,
		pendingRequests: 0,
		created: false,
		loadError
	};
}

export async function load({
	params,
	locals,
	cookies,
	url,
	parent
}) {
	let pool: PoolView;
	try {
		pool = await readPool(params.id, locals, cookies);
	} catch (err) {
		if (err instanceof ApiError && err.status === 404) {
			throw error(404, 'Pool not found');
		}
		return emptyPoolPage(null, err instanceof Error ? err.message : 'Could not load the pool.');
	}

	// A non-Member of an unlisted Pool sees only its preview: no Bets, Picks or Leaderboard (US37).
	if (pool.view === 'preview') {
		return emptyPoolPage(pool);
	}

	// Not awaited yet, so it loads in parallel with the Picks and pending requests below.
	const leaderboardRequest = getLeaderboard(pool.id, locals.session?.access_token).then(
		(leaderboard) => ({ leaderboard, leaderboardLoadError: null as string | null }),
		(err) => ({
			leaderboard: [] as LeaderboardEntry[],
			leaderboardLoadError: err instanceof Error ? err.message : 'Could not load leaderboard.'
		})
	);

	const { user } = await parent();
	// Only the Creator can list pending Join requests (US35); a failed count only hides the badge.
	const pendingRequestsRequest =
		locals.session && user?.id === pool.creator.id
			? listJoinRequests(pool.id, locals.session.access_token).then(
					(requests) => requests.length,
					() => 0
				)
			: Promise.resolve(0);

	const picksData = await loadPicks(pool.id, locals, cookies);

	return {
		pool,
		...picksData,
		pendingRequests: await pendingRequestsRequest,
		...(await leaderboardRequest),
		loadError: null,
		created: url.searchParams.has('created')
	};
}

/** After logging in, come back to the Pool itself, not to the action's URL. */
const poolPath = ({ params }: { params: { id: string } }) => `/pools/${params.id}`;

type PoolEvent = { params: { id: string }; locals: App.Locals; cookies: Cookies; url: URL };

function requirePoolSession(event: PoolEvent) {
	if (!event.locals.session) {
		redirect(303, loginPath(new URL(poolPath(event), event.url)));
	}
	return event.locals.session;
}

/** Submits a Creator action and returns an action failure when the API refuses it. */
async function submitPoolChange<Fields extends { action: string }>(
	event: PoolEvent,
	call: (accessToken: string) => Promise<unknown>,
	fields: Fields,
	fallbackError: string
) {
	const session = requirePoolSession(event);
	const { locals, cookies, url } = event;
	const back = new URL(poolPath(event), url);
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
	action: 'updatePool' | 'closePicking' | 'lockPicks',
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

export const actions = {
	join: (event) => membershipAction('join', event, poolPath(event), (token) => requestToJoin(event.params.id, token)),

	cancelRequest: (event) =>
		membershipAction('cancelRequest', event, poolPath(event), (token) => cancelJoinRequest(event.params.id, token)),

	leave: (event) => membershipAction('leave', event, poolPath(event), (token) => leavePool(event.params.id, token)),

	updatePool: async (event) => {
		requirePoolSession(event);
		const values = readPoolForm(await event.request.formData());
		const { errors, input } = validatePoolUpdate(values);
		if (!input) {
			return fail(400, { action: 'updatePool' as const, ...poolFormError(errors, values) });
		}
		return changePool('updatePool', event, (token) => updatePool(event.params.id, input, token), values);
	},

	closePicking: (event) => changePool('closePicking', event, (token) => closePicking(event.params.id, token)),

	lockPicks: (event) => changePool('lockPicks', event, (token) => lockPicks(event.params.id, token)),

	deletePool: async (event) => {
		const failure = await submitPoolChange(
			event,
			(token) => deletePool(event.params.id, token),
			{ action: 'deletePool' as const },
			'Could not delete the pool.'
		);
		if (failure) return failure;
		redirect(303, '/');
	},

	deleteBet: async (event) => {
		requirePoolSession(event);
		const betId = readField(await event.request.formData(), 'bet_id').trim();
		const fields = { action: 'deleteBet' as const, betId };
		if (!betId) {
			return fail(400, { ...fields, error: 'Reload the page and try again.' });
		}

		const failure = await submitPoolChange(event, (token) => deleteBet(betId, token), fields, 'Could not delete the bet.');
		return failure ?? { ...fields, deleted: true };
	},

	resolve: async ({ params, request, locals, cookies, url }) => {
		if (!locals.session) {
			redirect(303, loginPath(url));
		}

		const form = await request.formData();
		const betId = readField(form, 'bet_id').trim();
		const winningOutcomeId = readField(form, 'winning_outcome_id').trim();
		const isText = readField(form, 'resolution_type') === 'text';
		const judgementFields = [...form.entries()].filter(([name]) => name.startsWith('judgement:'));
		const judgements: Judgements = Object.fromEntries(
			judgementFields
				.filter(([, value]) => value === 'correct' || value === 'incorrect')
				.map(([name, value]) => [name.slice('judgement:'.length), value === 'correct'])
		);
		const fields = { action: 'resolve' as const, betId, winningOutcomeId, judgements };
		if (!betId) {
			return fail(400, { ...fields, error: 'Reload the page and try again.' });
		}
		if (isText && judgementFields.length !== Object.keys(judgements).length) {
			return fail(400, { ...fields, error: 'Classify every answer to this bet.' });
		}
		if (!isText && !winningOutcomeId) {
			return fail(400, {
				...fields,
				error: 'Choose a winning outcome before resolving.'
			});
		}

		try {
			const resolution = isText ? { judgements } : { winning_outcome_id: winningOutcomeId };
			await resolveBet(params.id, betId, resolution, locals.session.access_token);
		} catch (err) {
			if (err instanceof ApiError && err.status === 401) {
				await endSession(locals, cookies);
				redirect(303, loginPath(url));
			}
			const status = err instanceof ApiError && [400, 403, 404, 409].includes(err.status)
				? err.status : 502;
			return fail(status, {
				...fields,
				error: err instanceof Error ? err.message : 'Could not resolve the bet.'
			});
		}

		return { action: 'resolve' as const, betId, resolved: true };
	},

	disableResolveConfirm: async (event) => {
		const session = requirePoolSession(event);
		const { request, locals, cookies, url } = event;
		const form = await request.formData();
		const betId = readField(form, 'bet_id').trim();

		try {
			await updateCurrentUser({ confirm_before_resolution: false }, session.access_token);
		} catch (err) {
			if (err instanceof ApiError && err.status === 401) {
				await endSession(locals, cookies);
				redirect(303, loginPath(new URL(poolPath(event), url)));
			}
			if (err instanceof ApiError && err.status === 403) {
				redirect(303, '/no-user');
			}
			const status = err instanceof ApiError && err.status === 400 ? 400 : 502;
			return fail(status, {
				action: 'disableResolveConfirm' as const,
				betId,
				error: err instanceof Error ? err.message : 'Could not update your setting.'
			});
		}

		return { action: 'disableResolveConfirm' as const, betId, confirm_before_resolution: false };
	},

	addBet: async ({
		params,
		request,
		locals,
		cookies,
		url
	}) => {
		if (!locals.session) {
			redirect(303, loginPath(url));
		}

		const form = await request.formData();
		const values: BetValues = {
			statement: readField(form, 'statement').trim(),
			answer_type: readField(form, 'answer_type') || 'choice',
			options: form.getAll('options').map((value) =>
				typeof value === 'string' ? value.trim() : ''
			),
			presentation: readField(form, 'presentation') || 'radio'
		};
		const { fields, input } = validateBet(values);
		if (!input) {
			return fail(400, {
				action: 'addBet' as const,
				error: 'Please fix the errors below.',
				fields,
				values
			});
		}

		try {
			await createBet(
				params.id,
				input,
				locals.session.access_token
			);
		} catch (err) {
			if (err instanceof ApiError && err.status === 401) {
				await endSession(locals, cookies);
				redirect(303, loginPath(url));
			}
			// A 403 here can mean a different owner, so show the explanation instead of /no-user.
			if (err instanceof ApiError && [400, 403, 404].includes(err.status)) {
				return fail(err.status, {
					action: 'addBet' as const,
					error: err.message,
					values
				});
			}
			return fail(502, {
				action: 'addBet' as const,
				error: err instanceof Error ? err.message : 'Could not add the bet.',
				values
			});
		}

		return { action: 'addBet' as const, added: true };
	},

	updateBet: async (event) => {
		requirePoolSession(event);

		const form = await event.request.formData();
		const betId = readField(form, 'bet_id').trim();
		const structureLocked = readField(form, 'structure_locked') === '1';
		const statement = readField(form, 'statement').trim();
		const rawPresentation = form.has('presentation') ? readField(form, 'presentation') : null;
		const values: BetValues = {
			statement,
			answer_type: readField(form, 'answer_type') || 'choice',
			options: form.getAll('options').map((value) => (typeof value === 'string' ? value.trim() : '')),
			presentation: rawPresentation || 'radio'
		};

		if (!betId) {
			return fail(400, {
				action: 'updateBet' as const,
				betId,
				error: 'Reload the page and try again.',
				values
			});
		}

		const { fields, input } = structureLocked
			? validateLockedBetUpdate(statement, rawPresentation)
			: validateBet(values);
		if (!input) {
			return fail(400, {
				action: 'updateBet' as const,
				betId,
				error: 'Please fix the errors below.',
				fields,
				values
			});
		}

		const failure = await submitPoolChange(
			event,
			(token) => updateBet(betId, input, token),
			{ action: 'updateBet' as const, betId, values },
			'Could not update the bet.'
		);
		return failure ?? { action: 'updateBet' as const, betId, saved: true };
	},

	withdrawPick: async (event) => {
		requirePoolSession(event);

		const form = await event.request.formData();
		const betId = readField(form, 'bet_id').trim();
		const fields = { action: 'withdrawPick' as const, betId };
		if (!betId) {
			return fail(400, {
				...fields,
				error: 'This form does not say which bet it is for. Reload the page and try again.'
			});
		}

		const failure = await submitPoolChange(
			event,
			(token) => withdrawPick({ pool_id: event.params.id, bet_id: betId }, token),
			fields,
			'Could not withdraw your pick.'
		);
		return failure ?? { ...fields, withdrawn: true };
	},

	pick: async ({
		params,
		request,
		locals,
		cookies,
		url
	}) => {
		if (!locals.session) {
			redirect(303, loginPath(url));
		}

		const form = await request.formData();
		const betId = readField(form, 'bet_id').trim();
		const { answer, outcomeId, answerText, error: answerError } = readAnswer(form);
		const noun = form.has('answer_text') ? 'answer' : 'pick';
		if (!betId || !answer) {
			return fail(400, {
				action: 'pick' as const,
				betId,
				outcomeId,
				answerText,
				error: answerError ?? 'This form does not say which bet it is for. Reload the page and try again.'
			});
		}

		try {
			await savePick(
				params.id,
				betId,
				answer,
				locals.session.access_token
			);
		} catch (err) {
			if (err instanceof ApiError && err.status === 401) {
				await endSession(locals, cookies);
				redirect(303, loginPath(url));
			}
			if (err instanceof ApiError && err.noUser) {
				redirect(303, '/no-user');
			}
			// Another 403 means the User is not a Member (US35): explain it on the Bet.
			if (err instanceof ApiError && [400, 403, 404].includes(err.status)) {
				return fail(400, {
					action: 'pick' as const,
					betId,
					outcomeId,
					answerText,
					error: err.message
				});
			}
			return fail(502, {
				action: 'pick' as const,
				betId,
				outcomeId,
				answerText,
				error: err instanceof Error ? err.message : `Could not save your ${noun}.`
			});
		}

		return {
			action: 'pick' as const,
			betId,
			outcomeId,
			answerText,
			saved: true
		};
	}
};
