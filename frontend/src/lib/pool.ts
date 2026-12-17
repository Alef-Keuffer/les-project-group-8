import { readField } from '#lib/form.ts';
import type { Bet, CreatePoolInput, Outcome, UpdatePoolInput } from '#lib/types.ts';

export const POOL_NAME_MAX = 120;
export const POOL_DESCRIPTION_MAX = 500;

export type PoolFieldErrors = {
	name?: string;
	description?: string;
	deadline?: string;
	lock_at?: string;
};

export type PoolFormValues = {
	name: string;
	description: string;
	listed: boolean;
	deadline?: string;
	lock_at?: string;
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

function validatePoolFields(values: {
	name: string;
	description: string;
	deadline?: string;
}): { errors: PoolFieldErrors; deadlineIso?: string } {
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

	return { errors, deadlineIso };
}

/** Checks a new Pool; `input` (with the deadline as UTC ISO) is set only when there are no errors. */
export function validatePool(values: CreatePoolInput): { errors: PoolFieldErrors; input?: CreatePoolInput } {
	const { errors, deadlineIso } = validatePoolFields(values);
	const { lock_at, ...pool } = values;
	const lock = validateLockAt(lock_at ?? '', deadlineIso);
	if (lock.error) errors.lock_at = lock.error;
	if (Object.keys(errors).length > 0 || !deadlineIso) {
		return { errors };
	}
	return { errors, input: { ...pool, deadline: deadlineIso, ...(lock.iso ? { lock_at: lock.iso } : {}) } };
}

/** Checks Edit Pool fields (US45, US46, US49): name and description use create rules, deadline and lock_at are checked when present. */
export function validatePoolUpdate(values: PoolFormValues): { errors: PoolFieldErrors; input?: UpdatePoolInput } {
	const { errors, deadlineIso } = validatePoolFields(values);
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
			...(lockAt !== undefined ? { lock_at: lockAt } : {})
		}
	};
}

/** Checks an optional Pick lock time (US46): empty clears it (`null`); otherwise must be a zoned timestamp no later than the deadline. */
export function validateLockAt(
	value: string,
	deadlineIso?: string
): { error?: string; iso?: string | null } {
	if (!value) {
		return { iso: null };
	}
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		return { error: 'Pick lock is not a valid date.' };
	}
	if (!/(Z|[+-]\d\d:\d\d)$/i.test(value)) {
		return { error: 'Pick lock must include a time zone.' };
	}
	if (deadlineIso && date.getTime() > new Date(deadlineIso).getTime()) {
		return { error: 'Pick lock must be no later than the deadline.' };
	}
	return { iso: date.toISOString() };
}

/** Checks a deadline posted with its time zone, for a new Pool or a moved one (US45); `iso` is set only when it is valid. */
export function validateDeadline(value: string): { error?: string; iso?: string } {
	if (!value) {
		return { error: 'Choose a deadline.' };
	}
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		return { error: 'Deadline is not a valid date.' };
	}
	// Without a zone, Date reads it in the server's zone, not the User's.
	if (!/(Z|[+-]\d\d:\d\d)$/i.test(value)) {
		return { error: 'Deadline must include a time zone.' };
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
