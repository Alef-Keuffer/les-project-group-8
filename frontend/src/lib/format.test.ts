import { describe, expect, it } from 'vitest';
import {
	formatDeadline,
	formatShortDate,
	formatTimeLeft,
	initials,
	isClosingSoon,
	localInputToIso,
	toLocalInput
} from './format.ts';

describe('formatDeadline', () => {
	it('formats an ISO timestamp in explicit time zones', () => {
		const iso = '2026-12-01T18:05:00Z';
		expect(formatDeadline(iso, 'UTC')).toBe('01 Dec 2026, 18:05');
		expect(formatDeadline(iso, 'America/New_York')).toBe('01 Dec 2026, 13:05');
		expect(formatDeadline(iso, 'Asia/Kolkata')).toBe('01 Dec 2026, 23:35');
	});

	it('formats an ISO timestamp in the ambient local time zone when no timeZone is given', () => {
		const iso = '2026-12-01T18:05:00Z';
		const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		expect(formatDeadline(iso)).toBe(formatDeadline(iso, localZone));
	});

	it('returns an invalid ISO string unchanged', () => {
		expect(formatDeadline('not a date')).toBe('not a date');
	});
});

describe('formatShortDate', () => {
	it('formats a compact date and time in explicit time zones', () => {
		const iso = '2026-12-01T18:05:00Z';
		expect(formatShortDate(iso, 'UTC')).toBe('Dec 1, 18:05');
		expect(formatShortDate(iso, 'America/New_York')).toBe('Dec 1, 13:05');
		expect(formatShortDate(iso, 'Asia/Tokyo')).toBe('Dec 2, 03:05');
	});

	it('formats in the ambient local time zone when no timeZone is given', () => {
		const iso = '2026-12-01T18:05:00Z';
		const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		expect(formatShortDate(iso)).toBe(formatShortDate(iso, localZone));
	});

	it('returns an invalid ISO string unchanged', () => {
		expect(formatShortDate('not a date')).toBe('not a date');
	});
});

describe('toLocalInput and localInputToIso', () => {
	it('round-trip a timestamp to the minute in any timezone', () => {
		const iso = '2026-12-01T18:05:00.000Z';
		expect(toLocalInput(iso)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
		expect(localInputToIso(toLocalInput(iso))).toBe(iso);
	});

	it('toLocalInput returns an empty string for an invalid ISO', () => {
		expect(toLocalInput('nope')).toBe('');
	});

	it('localInputToIso returns null for empty or invalid input', () => {
		expect(localInputToIso('')).toBeNull();
		expect(localInputToIso('nope')).toBeNull();
	});
});

describe('formatTimeLeft', () => {
	const now = Date.parse('2026-12-01T12:00:00Z');

	it('formats days, hours, and minutes when at least one day remains', () => {
		expect(formatTimeLeft('2026-12-03T15:07:00Z', now)).toBe('02d 03h 07m left');
	});

	it('formats hours and minutes when under a day remains', () => {
		expect(formatTimeLeft('2026-12-01T14:05:00Z', now)).toBe('02h 05m left');
	});

	it('formats minutes when under an hour remains', () => {
		expect(formatTimeLeft('2026-12-01T12:25:00Z', now)).toBe('25m left');
	});

	it('clamps sub-minute positive intervals to 1m left', () => {
		expect(formatTimeLeft('2026-12-01T12:00:15Z', now)).toBe('1m left');
	});

	it('returns null when the deadline is now or in the past', () => {
		expect(formatTimeLeft('2026-12-01T12:00:00Z', now)).toBeNull();
		expect(formatTimeLeft('2026-12-01T11:59:59Z', now)).toBeNull();
	});

	it('returns null for an invalid ISO string', () => {
		expect(formatTimeLeft('not a date', now)).toBeNull();
	});
});

describe('isClosingSoon', () => {
	const now = Date.parse('2026-12-01T12:00:00Z');

	it('returns true when the deadline is ahead and within 24 hours', () => {
		expect(isClosingSoon('2026-12-01T12:01:00Z', now)).toBe(true);
		expect(isClosingSoon('2026-12-02T12:00:00Z', now)).toBe(true);
	});

	it('returns false when the deadline is more than 24 hours away', () => {
		expect(isClosingSoon('2026-12-02T12:00:01Z', now)).toBe(false);
	});

	it('returns false when the deadline is now, in the past, or invalid', () => {
		expect(isClosingSoon('2026-12-01T12:00:00Z', now)).toBe(false);
		expect(isClosingSoon('2026-12-01T11:00:00Z', now)).toBe(false);
		expect(isClosingSoon('not a date', now)).toBe(false);
	});
});

describe('initials', () => {
	it('returns the first two characters for single-word names', () => {
		expect(initials('Alice')).toBe('AL');
		expect(initials('a')).toBe('A');
	});

	it('returns the first and last initials for multi-word names', () => {
		expect(initials('Ana Silva')).toBe('AS');
		expect(initials('Ana Maria Silva')).toBe('AS');
	});

	it('trims extra whitespace', () => {
		expect(initials('  Ana   Silva  ')).toBe('AS');
	});

	it('returns ? for empty or whitespace-only names', () => {
		expect(initials('')).toBe('?');
		expect(initials('   ')).toBe('?');
	});
});
