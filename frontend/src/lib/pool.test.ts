import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { betTimeError, hasLeaderboard, poolFormError, readPoolForm, validateBetTimes, validatePool, validatePoolUpdate } from './pool.ts';

const valid = { name: 'World Cup', description: '', deadline: '2026-12-01T18:00:00.000Z' };

describe('validatePool', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-11-19T12:00:00Z'));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('accepts a valid pool and normalizes the deadline to ISO', () => {
		const deadline = '2026-12-01T18:00:00+01:00';
		expect(validatePool({ ...valid, deadline })).toEqual({
			errors: {},
			input: { ...valid, deadline: '2026-12-01T17:00:00.000Z' }
		});
	});

	it('accepts a 120-character name and a 500-character description', () => {
		const result = validatePool({ ...valid, name: 'n'.repeat(120), description: 'd'.repeat(500) });
		expect(result.errors).toEqual({});
		expect(result.input).toBeDefined();
	});

	it.each([
		[{ name: '' }, { name: 'Name cannot be empty.' }],
		[{ name: 'n'.repeat(121) }, { name: 'Name must be at most 120 characters.' }],
		[{ description: 'd'.repeat(501) }, { description: 'Description must be at most 500 characters.' }],
		[{ deadline: '' }, { deadline: 'Choose a deadline.' }],
		[{ deadline: 'soon' }, { deadline: 'Deadline is not a valid date.' }],
		[{ deadline: '2026-12-01T18:00' }, { deadline: 'Deadline must include a time zone.' }],
		[{ deadline: '2026-11-19T12:00:00Z' }, { deadline: 'Deadline must be in the future.' }],
		[{ deadline: '2026-11-18T12:00:00Z' }, { deadline: 'Deadline must be in the future.' }]
	])('rejects %j', (change, errors) => {
		expect(validatePool({ ...valid, ...change })).toEqual({ errors });
	});

	it('reports every invalid field at once', () => {
		expect(Object.keys(validatePool({ name: '', description: 'd'.repeat(501), deadline: '' }).errors))
			.toEqual(['name', 'description', 'deadline']);
	});

	it('takes each Pick visibility and normalizes a set reveal time to ISO (48.1)', () => {
		expect(validatePool({ ...valid, listed: false, pick_visibility: 'always' }).input).toEqual({
			...valid,
			listed: false,
			deadline: '2026-12-01T18:00:00.000Z',
			pick_visibility: 'always'
		});
		const revealAt = '2026-12-01T18:00:00+01:00';
		expect(
			validatePool({
				...valid,
				listed: false,
				pick_visibility: 'at_reveal_time',
				reveal_at: revealAt
			}).input
		).toEqual({
			...valid,
			listed: false,
			deadline: '2026-12-01T18:00:00.000Z',
			pick_visibility: 'at_reveal_time',
			reveal_at: '2026-12-01T17:00:00.000Z'
		});
	});

	it.each([
		[{ pick_visibility: 'sometimes' }, { pick_visibility: 'Choose a pick visibility.' }],
		[
			{ pick_visibility: 'at_reveal_time' },
			{ reveal_at: 'Choose a reveal time.' }
		],
		[
			{ pick_visibility: 'at_reveal_time', reveal_at: 'soon' },
			{ reveal_at: 'Reveal time is not a valid date.' }
		],
		[
			{ pick_visibility: 'at_reveal_time', reveal_at: '2026-12-01T18:00' },
			{ reveal_at: 'Reveal time must include a time zone.' }
		],
		[
			{ pick_visibility: 'at_reveal_time', reveal_at: '2026-11-19T12:00:00Z' },
			{ reveal_at: 'Reveal time must be in the future.' }
		]
	])('rejects invalid Pick visibility or reveal time %j', (change, errors) => {
		expect(validatePool({ ...valid, listed: false, ...change })).toEqual({ errors });
	});
});

describe('validatePoolUpdate', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-11-19T12:00:00Z'));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('accepts an open pool update and normalizes the deadline to ISO', () => {
		const deadline = '2026-12-01T18:00:00+01:00';
		expect(validatePoolUpdate({ name: 'World Cup', description: 'Finals', listed: true, deadline })).toEqual({
			errors: {},
			input: { name: 'World Cup', description: 'Finals', listed: true, deadline: '2026-12-01T17:00:00.000Z' }
		});
	});

	it('accepts lock_at no later than the deadline, and empty lock_at as null (46.1, 46.7)', () => {
		expect(
			validatePoolUpdate({
				name: 'World Cup',
				description: '',
				listed: true,
				deadline: '2026-12-01T18:00:00Z',
				lock_at: '2026-12-01T17:00:00Z'
			})
		).toEqual({
			errors: {},
			input: {
				name: 'World Cup',
				description: '',
				listed: true,
				deadline: '2026-12-01T18:00:00.000Z',
				lock_at: '2026-12-01T17:00:00.000Z'
			}
		});

		expect(
			validatePoolUpdate({
				name: 'World Cup',
				description: '',
				listed: true,
				deadline: '2026-12-01T18:00:00Z',
				lock_at: ''
			})
		).toEqual({
			errors: {},
			input: {
				name: 'World Cup',
				description: '',
				listed: true,
				deadline: '2026-12-01T18:00:00.000Z',
				lock_at: null
			}
		});
	});

	it.each([
		[{ deadline: '2026-12-01T18:00:00Z', lock_at: '2026-12-01T18:01:00Z' }, { lock_at: 'Pick lock must be no later than the deadline.' }],
		[{ deadline: '2026-12-01T18:00:00Z', lock_at: 'not-a-date' }, { lock_at: 'Pick lock is not a valid date.' }],
		[{ deadline: '2026-12-01T18:00:00Z', lock_at: '2026-12-01T17:00' }, { lock_at: 'Pick lock must include a time zone.' }]
	])('rejects invalid lock_at %j (46.2)', (change, errors) => {
		expect(validatePoolUpdate({ name: 'World Cup', description: '', listed: false, ...change })).toEqual({ errors });
	});

	it('accepts a closed pool update without a deadline', () => {
		expect(validatePoolUpdate({ name: 'World Cup', description: '', listed: false })).toEqual({
			errors: {},
			input: { name: 'World Cup', description: '', listed: false }
		});
	});

	it.each([
		[{ name: '' }, { name: 'Name cannot be empty.' }],
		[{ name: 'n'.repeat(121) }, { name: 'Name must be at most 120 characters.' }],
		[{ description: 'd'.repeat(501) }, { description: 'Description must be at most 500 characters.' }],
		[{ deadline: '' }, { deadline: 'Choose a deadline.' }],
		[{ deadline: '2026-11-18T12:00:00Z' }, { deadline: 'Deadline must be in the future.' }]
	])('rejects %j with the create form errors', (change, errors) => {
		expect(validatePoolUpdate({ name: 'World Cup', description: '', listed: false, ...change })).toEqual({ errors });
	});

	it('sends Pick visibility and reveal time when the form has them (48.1)', () => {
		expect(
			validatePoolUpdate({
				name: 'World Cup',
				description: '',
				listed: false,
				pick_visibility: 'at_reveal_time',
				reveal_at: '2026-12-01T18:00:00+01:00'
			}).input
		).toEqual({
			name: 'World Cup',
			description: '',
			listed: false,
			pick_visibility: 'at_reveal_time',
			reveal_at: '2026-12-01T17:00:00.000Z'
		});
	});

	it('accepts a past reveal time unchanged on edit, leaving the future check to the API (48.6)', () => {
		expect(
			validatePoolUpdate({
				name: 'World Cup',
				description: '',
				listed: false,
				pick_visibility: 'at_reveal_time',
				reveal_at: '2026-11-01T12:00:00Z'
			}).input
		).toEqual({
			name: 'World Cup',
			description: '',
			listed: false,
			pick_visibility: 'at_reveal_time',
			reveal_at: '2026-11-01T12:00:00Z'
		});
	});

	it('keeps a stored reveal time’s microseconds when editing another field (48.5)', () => {
		const revealAt = '2030-06-15T13:30:12.345678Z';
		expect(
			validatePoolUpdate({
				name: 'World Cup',
				description: '',
				listed: false,
				pick_visibility: 'at_reveal_time',
				reveal_at: revealAt
			}).input
		).toEqual({
			name: 'World Cup',
			description: '',
			listed: false,
			pick_visibility: 'at_reveal_time',
			reveal_at: revealAt
		});
	});
});

describe('readPoolForm', () => {
	it('trims text fields, parses listed, and omits missing deadline unless required', () => {
		const form = new FormData();
		form.set('name', '  World Cup  ');
		form.set('description', '  Finals  ');

		expect(readPoolForm(form)).toEqual({
			name: 'World Cup',
			description: 'Finals',
			listed: false
		});
		expect(readPoolForm(form, { requireDeadline: true })).toEqual({
			name: 'World Cup',
			description: 'Finals',
			listed: false,
			deadline: ''
		});
	});

	it('includes trimmed deadline and true listed when present', () => {
		const form = new FormData();
		form.set('name', 'Derby');
		form.set('description', '');
		form.set('listed', 'on');
		form.set('deadline', '  2026-12-01T18:00:00Z  ');

		expect(readPoolForm(form)).toEqual({
			name: 'Derby',
			description: '',
			listed: true,
			deadline: '2026-12-01T18:00:00Z'
		});
	});

	it('reads Pick visibility and reveal time when present', () => {
		const form = new FormData();
		form.set('name', 'Derby');
		form.set('description', '');
		form.set('pick_visibility', 'at_reveal_time');
		form.set('reveal_at', '2030-06-08T20:00:00.000Z');

		expect(readPoolForm(form)).toEqual({
			name: 'Derby',
			description: '',
			listed: false,
			pick_visibility: 'at_reveal_time',
			reveal_at: '2030-06-08T20:00:00.000Z'
		});
	});
});

describe('poolFormError', () => {
	it('builds the 400 validation failure payload', () => {
		const values = { name: '', description: '', listed: false };
		const errors = { name: 'Name cannot be empty.' };
		expect(poolFormError(errors, values)).toEqual({
			error: 'Please fix the errors below.',
			fields: errors,
			values
		});
	});
});

describe('hasLeaderboard', () => {
	it.each([
		['an open Pool with no closed Bet', 'OPEN', ['OPEN', 'LOCKED'], false],
		['an open Pool with one closed Bet (47.8)', 'OPEN', ['OPEN', 'CLOSED'], true],
		['a locked Pool with one closed Bet (47.8)', 'LOCKED', ['CLOSED'], true],
		['a closed Pool', 'CLOSED', [], true],
		['a resolved Pool', 'RESOLVED', ['CLOSED'], true]
	] as const)('%s', (_, status, betStatuses, expected) => {
		expect(hasLeaderboard({ status, bets: betStatuses.map((betStatus) => ({ status: betStatus })) })).toBe(expected);
	});
});

describe('validateBetTimes (US47)', () => {
	it('normalizes zoned times to UTC ISO', () => {
		expect(validateBetTimes({ lock_at: '2030-06-08T19:00:00+01:00', deadline: '2030-06-08T20:00:00Z' }, { clearable: false })).toEqual({
			fields: {},
			times: { lock_at: '2030-06-08T18:00:00.000Z', deadline: '2030-06-08T20:00:00.000Z' }
		});
	});

	it.each([
		[false, {}],
		[true, { lock_at: null, deadline: null }]
	])('turns empty times, clearable %s, into %o', (clearable, times) => {
		expect(validateBetTimes({ lock_at: '', deadline: '' }, { clearable })).toEqual({ fields: {}, times });
	});

	it('leaves out times that were not posted', () => {
		expect(validateBetTimes({}, { clearable: true })).toEqual({ fields: {}, times: {} });
	});

	it.each([
		[{ deadline: 'soon' }, { deadline: 'Bet deadline is not a valid date.' }],
		[{ lock_at: '2030-06-08T18:00' }, { lock_at: 'Pick lock must include a time zone.' }],
		[
			{ lock_at: '2030-06-08T21:00:00Z', deadline: '2030-06-08T20:00:00Z' },
			{ lock_at: "Pick lock must be no later than the bet's deadline." }
		]
	])('refuses %o', (values, fields) => {
		expect(validateBetTimes(values, { clearable: false }).fields).toEqual(fields);
	});
});

describe('betTimeError (US47)', () => {
	it('puts a refused Bet time on its field', () => {
		const message = "Field 'deadline' must be no later than the pool's deadline.";
		expect(betTimeError(message)).toEqual({ deadline: message });
	});

	it('ignores other errors', () => {
		expect(betTimeError('Bets cannot be added while picks are locked.')).toBeUndefined();
	});
});
