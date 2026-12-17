import { readField } from '#lib/form.ts';
import type { Bet, BetStatus, BetTimesInput, CreatePoolInput, Outcome, PickVisibility, PoolStatus, UpdatePoolInput } from '#lib/types.ts';

export const POOL_NAME_MAX = 120;
export const POOL_DESCRIPTION_MAX = 500;

export const PICK_VISIBILITIES: PickVisibility[] = [
	'always',
	'at_bet_deadline',
	'at_pool_deadline',
	'at_reveal_time'
];

export const PICK_VISIBILITY_LABELS: Record<PickVisibility, string> = {
	always: 'Always',
	at_bet_deadline: "At the bet's deadline",
	at_pool_deadline: "At the pool's deadline",
	at_reveal_time: 'At a set reveal time'
};

export function pickVisibilityLabel(value: PickVisibility): string {
	return PICK_VISIBILITY_LABELS[value];
}

/** Lowercase wording for the Pool page, e.g. "Picks show at the bet's deadline". */
export function pickVisibilitySummary(value: PickVisibility): string {
	return {
		always: 'always',
		at_bet_deadline: "at the bet's deadline",
		at_pool_deadline: "at the pool's deadline",
		at_reveal_time: 'at the reveal time'
	}[value];
}

export type PoolFieldErrors = {
	name?: string;
	description?: string;
	deadline?: string;
	lock_at?: string;
	pick_visibility?: string;
	reveal_at?: string;
};

export type PoolFormValues = {
	name: string;
	description: string;
	listed?: boolean;
	deadline?: string;
	lock_at?: string;
	pick_visibility?: string;
	reveal_at?: string;
};

export type PoolFormState = {
	error?: string;
	fields?: PoolFieldErrors;
	values?: Partial<PoolFormValues>;
};

/** Reads pool fields from a submitted form; `requireDeadline` reads it even when omitted (new Pool). */
export function readPoolForm(form: FormData, options: { requireDeadline: true }): PoolFormValues & { deadline: string };
export function readPoolForm(form: FormData, options?: { requireDeadline?: boolean }): PoolFormValues;
export function readPoolForm(form: FormData, options?: { requireDeadline?: boolean }): PoolFormValues {
	const values: PoolFormValues = {
		name: readField(form, 'name').trim(),
		description: readField(form, 'description').trim(),
		listed: form.get('listed') === 'on'
	};
	if (options?.requireDeadline || form.has('deadline')) {
		values.deadline = readField(form, 'deadline').trim();
	}
	if (form.has('lock_at')) {
		values.lock_at = readField(form, 'lock_at').trim();
	}
	if (form.has('pick_visibility')) {
		values.pick_visibility = readField(form, 'pick_visibility').trim();
	}
	if (form.has('reveal_at')) {
		values.reveal_at = readField(form, 'reveal_at').trim();
	}
	return values;
}

/** Shapes a 400 validation failure payload for create and edit pool forms. */
export function poolFormError<T extends PoolFormValues>(errors: PoolFieldErrors, values: T) {
	return {
		error: 'Please fix the errors below.',
		fields: errors,
		values
	};
}

function validatePoolFields(
	values: {
		name: string;
		description: string;
		deadline?: string;
		pick_visibility?: string;
		reveal_at?: string;
	},
	{ mustBeFutureReveal = false }: { mustBeFutureReveal?: boolean } = {}
): { errors: PoolFieldErrors; deadlineIso?: string; revealAtIso?: string; visibility?: PickVisibility } {
	const errors: PoolFieldErrors = {};

	if (!values.name) {
		errors.name = 'Name cannot be empty.';
	} else if (values.name.length > POOL_NAME_MAX) {
		errors.name = `Name must be at most ${POOL_NAME_MAX} characters.`;
	}

	if (values.description.length > POOL_DESCRIPTION_MAX) {
		errors.description = `Description must be at most ${POOL_DESCRIPTION_MAX} characters.`;
	}

	let deadlineIso: string | undefined;
	if (values.deadline !== undefined) {
		const deadline = validateDeadline(values.deadline);
		if (deadline.error) {
			errors.deadline = deadline.error;
		} else {
			deadlineIso = deadline.iso;
		}
	}

	let visibility: PickVisibility | undefined;
	if (values.pick_visibility !== undefined) {
		if (!PICK_VISIBILITIES.includes(values.pick_visibility as PickVisibility)) {
			errors.pick_visibility = 'Choose a pick visibility.';
		} else {
			visibility = values.pick_visibility as PickVisibility;
		}
	}

	let revealAtIso: string | undefined;
	if (visibility === 'at_reveal_time') {
		const revealAt = validateRevealTime(values.reveal_at ?? '', mustBeFutureReveal);
		if (revealAt.error) {
			errors.reveal_at = revealAt.error;
		} else {
			revealAtIso = revealAt.iso;
		}
	}

	return { errors, deadlineIso, revealAtIso, visibility };
}

/** Checks a new Pool; `input` (with dates as UTC ISO) is set only when there are no errors. */
export function validatePool(values: PoolFormValues): { errors: PoolFieldErrors; input?: CreatePoolInput } {
	const { errors, deadlineIso, revealAtIso, visibility } = validatePoolFields(values, {
		mustBeFutureReveal: true
	});
	const { lock_at, pick_visibility: _discardedVisibility, reveal_at: _discardedReveal, ...pool } = values;
	const lock = validateLockAt(lock_at ?? '', deadlineIso);
	if (lock.error) errors.lock_at = lock.error;
	if (Object.keys(errors).length > 0 || !deadlineIso) {
		return { errors };
	}
	return {
		errors,
		input: {
			...pool,
			deadline: deadlineIso,
			...(lock.iso ? { lock_at: lock.iso } : {}),
			...(visibility ? { pick_visibility: visibility } : {}),
			...(revealAtIso ? { reveal_at: revealAtIso } : {})
		} as CreatePoolInput
	};
}

/** Checks Edit Pool fields (US45, US46, US48, US49): name and description use create rules; timing fields are checked when present. */
export function validatePoolUpdate(values: PoolFormValues): { errors: PoolFieldErrors; input?: UpdatePoolInput } {
	const { errors, deadlineIso, revealAtIso, visibility } = validatePoolFields(values);
	let lockAt: string | null | undefined;
	if (values.lock_at !== undefined) {
		const lock = validateLockAt(values.lock_at, deadlineIso);
		if (lock.error) {
			errors.lock_at = lock.error;
		} else {
			lockAt = lock.iso;
		}
	}
	if (Object.keys(errors).length > 0) {
		return { errors };
	}
	return {
		errors,
		input: {
			name: values.name,
			description: values.description,
			listed: values.listed,
			...(deadlineIso ? { deadline: deadlineIso } : {}),
			...(lockAt !== undefined ? { lock_at: lockAt } : {}),
			...(visibility ? { pick_visibility: visibility } : {}),
			...(revealAtIso && visibility === 'at_reveal_time' ? { reveal_at: revealAtIso } : {})
		}
	};
}

/** A posted timestamp with its time zone; `label` names it in the error. */
function parseZonedTime(value: string, label: string): { error?: string; date?: Date } {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		return { error: `${label} is not a valid date.` };
	}
	// Without a zone, Date reads it in the server's zone, not the User's.
	if (!/(Z|[+-]\d\d:\d\d)$/i.test(value)) {
		return { error: `${label} must include a time zone.` };
	}
	return { date };
}

/** Checks an optional Pick lock time (US46): empty clears it (`null`); otherwise must be a zoned timestamp no later than the deadline. */
export function validateLockAt(
	value: string,
	deadlineIso?: string
): { error?: string; iso?: string | null } {
	if (!value) {
		return { iso: null };
	}
	const { error, date } = parseZonedTime(value, 'Pick lock');
	if (!date) {
		return { error };
	}
	if (deadlineIso && date.getTime() > new Date(deadlineIso).getTime()) {
		return { error: 'Pick lock must be no later than the deadline.' };
	}
	return { iso: date.toISOString() };
}

/** Checks a reveal time posted with its time zone (US48); `iso` is set only when it is valid. */
export function validateRevealTime(
	value: string,
	mustBeFuture: boolean
): { error?: string; iso?: string } {
	if (!value) {
		return { error: 'Choose a reveal time.' };
	}
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		return { error: 'Reveal time is not a valid date.' };
	}
	if (!/(Z|[+-]\d\d:\d\d)$/i.test(value)) {
		return { error: 'Reveal time must include a time zone.' };
	}
	if (mustBeFuture && date.getTime() <= Date.now()) {
		return { error: 'Reveal time must be in the future.' };
	}
	// A UTC timestamp can carry microseconds from reveal_now; keep it exact instead of
	// round-tripping through Date, which would truncate it.
	const utcIso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?Z$/.test(value);
	return { iso: utcIso ? value : date.toISOString() };
}

/** Checks a deadline posted with its time zone, for a new Pool or a moved one (US45); `iso` is set only when it is valid. */
export function validateDeadline(value: string): { error?: string; iso?: string } {
	if (!value) {
		return { error: 'Choose a deadline.' };
	}
	const { error, date } = parseZonedTime(value, 'Deadline');
	if (!date) {
		return { error };
	}
	if (date.getTime() <= Date.now()) {
		return { error: 'Deadline must be in the future.' };
	}
	return { iso: date.toISOString() };
}

export function getWinningOutcomeId(bet: Bet): string | null {
	return bet.resolution?.type === 'choice' ? bet.resolution.winning_outcome_id : null;
}

export function getWinningOutcome(bet: Bet): Outcome | undefined {
	const id = getWinningOutcomeId(bet);
	return id === null ? undefined : bet.options.find((option) => option.id === id);
}

/** The Leaderboard shows from the first closed Bet, or once the Pool closes (AC 47.8). */
export function hasLeaderboard(pool: { status: PoolStatus; bets: { status: BetStatus }[] }): boolean {
	return pool.status === 'CLOSED' || pool.status === 'RESOLVED' || pool.bets.some((bet) => bet.status === 'CLOSED');
}

export type BetTime = keyof BetTimesInput;
const BET_TIMES = ['lock_at', 'deadline'] as const satisfies readonly BetTime[];
const BET_TIME_LABELS: Record<BetTime, string> = { lock_at: 'Pick lock', deadline: 'Bet deadline' };

/** The Bet times a form posted (US47); Edit leaves out a time the Creator did not change. */
export function readBetTimes(form: FormData): Partial<Record<BetTime, string>> {
	const times: Partial<Record<BetTime, string>> = {};
	for (const name of BET_TIMES) {
		if (form.has(name)) times[name] = readField(form, name).trim();
	}
	return times;
}

/**
 * Checks a Bet's own times (US47): each a zoned timestamp, the lock no later than the Bet's deadline
 * when both are sent. An empty time is left out, or sent as `null` to clear it when `clearable` (Edit).
 * The API checks them against the Pool's deadline.
 */
export function validateBetTimes(
	values: Partial<Record<BetTime, string>>,
	{ clearable }: { clearable: boolean }
): { fields: Partial<Record<BetTime, string>>; times: BetTimesInput } {
	const fields: Partial<Record<BetTime, string>> = {};
	const times: BetTimesInput = {};
	for (const name of BET_TIMES) {
		const value = values[name];
		if (value === undefined) continue;
		if (!value) {
			if (clearable) times[name] = null;
			continue;
		}
		const { error, date } = parseZonedTime(value, BET_TIME_LABELS[name]);
		if (date) times[name] = date.toISOString();
		else fields[name] = error;
	}
	if (times.lock_at && times.deadline && Date.parse(times.lock_at) > Date.parse(times.deadline)) {
		fields.lock_at = "Pick lock must be no later than the bet's deadline.";
	}
	return { fields, times };
}

/** The API names a refused Bet time in its message, e.g. "Field 'deadline' must be ..." (US47). */
export function betTimeError(message: string): Partial<Record<BetTime, string>> | undefined {
	const name = /^Field '(lock_at|deadline)'/.exec(message)?.[1] as BetTime | undefined;
	return name ? { [name]: message } : undefined;
}
