import { describe, expect, it } from 'vitest';
import {
	inResetWindow,
	PASSWORD_MIN,
	recoveryStartedAt,
	RESET_WINDOW_SECONDS,
	validatePassword
} from './account.ts';

describe('validatePassword', () => {
	it('refuses passwords shorter than PASSWORD_MIN', () => {
		expect(validatePassword('')).toBe(`Password must be at least ${PASSWORD_MIN} characters.`);
		expect(validatePassword('12345')).toBe(`Password must be at least ${PASSWORD_MIN} characters.`);
	});

	it('accepts passwords of at least PASSWORD_MIN characters', () => {
		expect(validatePassword('123456')).toBeNull();
		expect(validatePassword('correct-horse-battery')).toBeNull();
	});
});

describe('recoveryStartedAt', () => {
	it('returns the timestamp of the GoTrue verifyOtp amr entry (method: otp, Unix seconds)', () => {
		const claims = { amr: [{ method: 'otp', timestamp: 1700000000 }] };
		expect(recoveryStartedAt(claims)).toBe(1700000000);
	});

	it('returns the timestamp of the recovery amr entry', () => {
		const claims = { amr: [{ method: 'recovery', timestamp: 1700000000 }] };
		expect(recoveryStartedAt(claims)).toBe(1700000000);
	});

	it('returns null for other or malformed amr claims', () => {
		expect(recoveryStartedAt({ amr: [{ method: 'password', timestamp: 1700000000 }] })).toBeNull();
		expect(recoveryStartedAt({ amr: [{ method: 'oauth', timestamp: 1700000000 }] })).toBeNull();
		expect(recoveryStartedAt({ amr: [{ method: 'otp' }] })).toBeNull();
		expect(recoveryStartedAt({ amr: [{ method: 'recovery' }] })).toBeNull();
		expect(recoveryStartedAt({ amr: ['recovery'] })).toBeNull();
		expect(recoveryStartedAt({ amr: ['otp'] })).toBeNull();
		expect(recoveryStartedAt({ amr: [null] })).toBeNull();
		expect(recoveryStartedAt({ amr: 'recovery' })).toBeNull();
		expect(recoveryStartedAt({})).toBeNull();
		expect(recoveryStartedAt(null)).toBeNull();
	});
});

describe('inResetWindow', () => {
	const now = 1700000000;

	it('is open for an hour after the reset link was opened', () => {
		expect(inResetWindow(now, now)).toBe(true);
		expect(inResetWindow(now - RESET_WINDOW_SECONDS + 1, now)).toBe(true);
	});

	it('is closed after that hour, and for sessions not from a reset link', () => {
		expect(inResetWindow(now - RESET_WINDOW_SECONDS, now)).toBe(false);
		expect(inResetWindow(null, now)).toBe(false);
	});
});
