import { isActionFailure, isRedirect, type Cookies } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RESET_DONE_COOKIE } from '#lib/server/session.ts';
import { actions, load } from './+page.server.ts';

function makeCookies(stored: Record<string, string> = {}) {
	const set = vi.fn();
	const cookies = {
		get: (name: string) => stored[name],
		set
	} as unknown as Cookies;
	return { cookies, set };
}

function makeLocals({
	loggedIn = true,
	recovery = true,
	sessionId = 'session-1' as string | null,
	updateResult = { error: null } as { error: { code?: string; status?: number; message?: string } | null },
	signOutResult = { error: null } as { error: { message?: string } | null }
} = {}) {
	const updateUser = vi.fn().mockResolvedValue(updateResult);
	const signOut = vi.fn().mockResolvedValue(signOutResult);
	const locals = {
		session: loggedIn ? { access_token: 'recovery-token' } : null,
		recovery,
		sessionId,
		supabase: { auth: { updateUser, signOut } }
	} as unknown as App.Locals;
	return { locals, updateUser, signOut };
}

function requestWithPassword(password: string): Request {
	const body = new FormData();
	body.set('password', password);
	return new Request('https://bets.example/reset-password', { method: 'POST', body });
}

describe('reset-password load', () => {
	it('disables the form when logged out', () => {
		const { locals } = makeLocals({ loggedIn: false, recovery: false, sessionId: null });
		const { cookies } = makeCookies();
		const event = { locals, cookies } as unknown as Parameters<typeof load>[0];
		expect(load(event)).toEqual({ canReset: false });
	});

	it('disables the form for a regular (non-recovery) logged-in session', () => {
		const { locals } = makeLocals({ loggedIn: true, recovery: false, sessionId: 'session-normal' });
		const { cookies } = makeCookies();
		const event = { locals, cookies } as unknown as Parameters<typeof load>[0];
		expect(load(event)).toEqual({ canReset: false });
	});

	it('disables the form when this recovery session already saved a new password', () => {
		const { locals } = makeLocals({ loggedIn: true, recovery: true, sessionId: 'session-1' });
		const { cookies } = makeCookies({ [RESET_DONE_COOKIE]: 'session-1' });
		const event = { locals, cookies } as unknown as Parameters<typeof load>[0];
		expect(load(event)).toEqual({ canReset: false });
	});

	it('enables the form for an active recovery session', () => {
		const { locals } = makeLocals({ loggedIn: true, recovery: true, sessionId: 'session-2' });
		const { cookies } = makeCookies({ [RESET_DONE_COOKIE]: 'session-1' });
		const event = { locals, cookies } as unknown as Parameters<typeof load>[0];
		expect(load(event)).toEqual({ canReset: true });
	});
});

describe('reset-password action', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('rejects submissions without a recovery session', async () => {
		const { locals, updateUser, signOut } = makeLocals({ loggedIn: true, recovery: false });
		const { cookies } = makeCookies();
		const event = {
			request: requestWithPassword('new-secret-123'),
			locals,
			cookies
		} as unknown as Parameters<typeof actions.default>[0];

		const result: unknown = await actions.default(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(403);
		}
		expect(updateUser).not.toHaveBeenCalled();
		expect(signOut).not.toHaveBeenCalled();
	});

	it('refuses a password shorter than 6 characters with the existing message', async () => {
		const { locals, updateUser, signOut } = makeLocals();
		const { cookies } = makeCookies();
		const event = {
			request: requestWithPassword('12345'),
			locals,
			cookies
		} as unknown as Parameters<typeof actions.default>[0];

		const result: unknown = await actions.default(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(400);
			expect(result.data).toEqual({
				error: 'Please fix the errors below.',
				fields: { password: 'Password must be at least 6 characters.' }
			});
		}
		expect(updateUser).not.toHaveBeenCalled();
		expect(signOut).not.toHaveBeenCalled();
	});

	it('returns 400 when Supabase rejects a weak password', async () => {
		const { locals, signOut } = makeLocals({
			updateResult: { error: { code: 'weak_password', status: 422, message: 'Password is too weak.' } }
		});
		const { cookies } = makeCookies();
		const event = {
			request: requestWithPassword('123456'),
			locals,
			cookies
		} as unknown as Parameters<typeof actions.default>[0];

		const result: unknown = await actions.default(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(400);
			expect(result.data).toEqual({
				error: 'Password is too weak.',
				fields: { password: 'Password is too weak.' }
			});
		}
		expect(signOut).not.toHaveBeenCalled();
	});

	it('returns 502 on a Supabase server failure', async () => {
		const { locals, signOut } = makeLocals({
			updateResult: { error: { status: 500, message: 'Auth service failed.' } }
		});
		const { cookies } = makeCookies();
		const event = {
			request: requestWithPassword('new-secret-123'),
			locals,
			cookies
		} as unknown as Parameters<typeof actions.default>[0];

		const result: unknown = await actions.default(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(502);
			expect(result.data).toEqual({ error: 'Auth service failed.', fields: {} });
		}
		expect(signOut).not.toHaveBeenCalled();
	});

	it('saves a valid password, signs out other sessions, marks the session reset, and redirects home', async () => {
		const { locals, updateUser, signOut } = makeLocals({ sessionId: 'session-42' });
		const { cookies, set } = makeCookies();
		const event = {
			request: requestWithPassword('new-secret-123'),
			locals,
			cookies
		} as unknown as Parameters<typeof actions.default>[0];

		try {
			await actions.default(event);
			expect.unreachable('Expected redirect to /');
		} catch (err) {
			expect(isRedirect(err)).toBe(true);
			if (isRedirect(err)) {
				expect(err.status).toBe(303);
				expect(err.location).toBe('/');
			}
		}

		expect(updateUser).toHaveBeenCalledExactlyOnceWith({ password: 'new-secret-123' });
		expect(signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'others' });
		expect(set).toHaveBeenCalledExactlyOnceWith(RESET_DONE_COOKIE, 'session-42', {
			httpOnly: true,
			path: '/reset-password',
			maxAge: 60 * 60,
			sameSite: 'lax'
		});
	});
});

describe('reset-password action when other sessions cannot be logged out', () => {
	it('keeps the saved password, marks the session reset, and says so', async () => {
		const { locals } = makeLocals({ signOutResult: { error: { message: 'Network down.' } } });
		const { cookies, set } = makeCookies();
		const event = {
			request: requestWithPassword('new-secret-123'),
			locals,
			cookies
		} as unknown as Parameters<typeof actions.default>[0];

		const result: unknown = await actions.default(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(502);
			expect(result.data).toEqual({
				error: 'Your new password is saved, but your other sessions could not be logged out. Log out on your other devices.',
				fields: {}
			});
		}
		expect(set).toHaveBeenCalledOnce();
	});
});
