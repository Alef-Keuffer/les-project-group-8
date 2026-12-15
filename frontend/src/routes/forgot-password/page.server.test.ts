import { isActionFailure, isRedirect } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RESET_SENT_MESSAGE } from '#lib/account.ts';
import { actions, load } from './+page.server.ts';

function requestWithEmail(email: string): Request {
	const body = new FormData();
	body.set('email', email);
	return new Request('https://bets.example/forgot-password', { method: 'POST', body });
}

function submitForgotPassword(email: string, resetResult: { error: { status?: number; message?: string } | null }) {
	const resetPasswordForEmail = vi.fn().mockResolvedValue(resetResult);
	const locals = {
		session: null,
		recovery: false,
		sessionId: null,
		supabase: { auth: { resetPasswordForEmail } }
	} as unknown as App.Locals;
	const event = {
		request: requestWithEmail(email),
		locals,
		url: new URL('https://bets.example/forgot-password')
	} as unknown as Parameters<typeof actions.default>[0];
	return { resetPasswordForEmail, run: () => actions.default(event) };
}

describe('forgot-password load', () => {
	it('allows a logged-out visitor', () => {
		const event = { locals: { session: null } } as unknown as Parameters<typeof load>[0];
		expect(load(event)).toBeUndefined();
	});

	it('redirects an already logged-in visitor home', () => {
		const event = {
			locals: { session: { access_token: 'token' } }
		} as unknown as Parameters<typeof load>[0];
		try {
			load(event);
			expect.unreachable('Expected redirect to /');
		} catch (err) {
			expect(isRedirect(err)).toBe(true);
			if (isRedirect(err)) {
				expect(err.status).toBe(303);
				expect(err.location).toBe('/');
			}
		}
	});
});

describe('forgot-password action', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('rejects an empty email without calling Supabase', async () => {
		const { resetPasswordForEmail, run } = submitForgotPassword('   ', { error: null });
		const result = await run();

		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(400);
			expect(result.data).toEqual({ error: 'Enter your email.', values: { email: '' } });
		}
		expect(resetPasswordForEmail).not.toHaveBeenCalled();
	});

	it('requests a reset link pointing to /auth/confirm and returns the neutral message', async () => {
		const { resetPasswordForEmail, run } = submitForgotPassword('  ana@example.com  ', {
			error: null
		});
		const result = await run();

		expect(resetPasswordForEmail).toHaveBeenCalledExactlyOnceWith('ana@example.com', {
			redirectTo: 'https://bets.example/auth/confirm'
		});
		expect(result).toEqual({ sent: true, message: RESET_SENT_MESSAGE });
	});

	it('returns the exact same neutral message when Supabase returns a 4xx error (e.g. unknown email)', async () => {
		const { resetPasswordForEmail, run } = submitForgotPassword('nobody@example.com', {
			error: { status: 400, message: 'User not found' }
		});
		const result = await run();

		expect(resetPasswordForEmail).toHaveBeenCalledExactlyOnceWith('nobody@example.com', {
			redirectTo: 'https://bets.example/auth/confirm'
		});
		expect(result).toEqual({ sent: true, message: RESET_SENT_MESSAGE });
	});

	it('returns the neutral message and logs when Supabase has a server outage', async () => {
		const error = { status: 503, message: 'Service unavailable' };
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const { run } = submitForgotPassword('ana@example.com', { error });
			const result = await run();

			expect(result).toEqual({ sent: true, message: RESET_SENT_MESSAGE });
			expect(errorSpy).toHaveBeenCalledExactlyOnceWith('resetPasswordForEmail failed:', error);
		} finally {
			errorSpy.mockRestore();
		}
	});
});
