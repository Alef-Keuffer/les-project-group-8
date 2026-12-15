import { isActionFailure, isRedirect } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { actions, load } from './+page.server.ts';

function loadEvent(query: string) {
	const verifyOtp = vi.fn();
	const event = {
		url: new URL(`https://bets.example/auth/confirm${query}`),
		locals: { supabase: { auth: { verifyOtp } } }
	} as unknown as Parameters<typeof load>[0];
	return { event, verifyOtp };
}

function actionEvent(fields: Record<string, string>, error: { message: string } | null = null) {
	const verifyOtp = vi.fn().mockResolvedValue({ error });
	const body = new FormData();
	for (const [key, value] of Object.entries(fields)) {
		body.set(key, value);
	}
	const event = {
		request: new Request('https://bets.example/auth/confirm', { method: 'POST', body }),
		locals: { supabase: { auth: { verifyOtp } } }
	} as unknown as Parameters<typeof actions.default>[0];
	return { event, verifyOtp };
}

async function redirectOf(promise: Promise<unknown>): Promise<{ status: number; location: string }> {
	try {
		await promise;
	} catch (err) {
		if (isRedirect(err)) return { status: err.status, location: err.location };
		throw err;
	}
	throw new Error('Expected a redirect');
}

describe('/auth/confirm load', () => {
	it('renders the recovery interstitial without calling verifyOtp', () => {
		const { event, verifyOtp } = loadEvent('?token_hash=abc&type=recovery');
		expect(load(event)).toMatchObject({
			valid: true,
			tokenHash: 'abc',
			type: 'recovery',
			submitLabel: 'Continue to reset your password',
			retry: { href: '/forgot-password', label: 'Request a new reset link' }
		});
		expect(verifyOtp).not.toHaveBeenCalled();
	});

	it('renders the email confirmation interstitial without calling verifyOtp', () => {
		const { event, verifyOtp } = loadEvent('?token_hash=abc&type=email');
		expect(load(event)).toMatchObject({
			valid: true,
			tokenHash: 'abc',
			type: 'email',
			submitLabel: 'Confirm my email',
			retry: { href: '/login', label: 'Go to log in' }
		});
		expect(verifyOtp).not.toHaveBeenCalled();
	});

	it('shows the expired state with the reset retry link when recovery has no token', () => {
		const { event, verifyOtp } = loadEvent('?type=recovery');
		expect(load(event)).toEqual({
			valid: false,
			retry: { href: '/forgot-password', label: 'Request a new reset link' }
		});
		expect(verifyOtp).not.toHaveBeenCalled();
	});

	it('shows the expired state with the login retry link for unknown types or empty params', () => {
		for (const query of ['?token_hash=abc&type=invite', '?token_hash=%20&type=email', '']) {
			const { event, verifyOtp } = loadEvent(query);
			expect(load(event)).toEqual({
				valid: false,
				retry: { href: '/login', label: 'Go to log in' }
			});
			expect(verifyOtp).not.toHaveBeenCalled();
		}
	});
});

describe('/auth/confirm action', () => {
	it('sends a valid reset link to "Choose a new password", logged in', async () => {
		const { event, verifyOtp } = actionEvent({ token_hash: 'abc', type: 'recovery' });
		expect(await redirectOf(actions.default(event))).toEqual({
			status: 303,
			location: '/reset-password'
		});
		expect(verifyOtp).toHaveBeenCalledExactlyOnceWith({ type: 'recovery', token_hash: 'abc' });
	});

	it('sends a valid confirmation link home, logged in', async () => {
		const { event, verifyOtp } = actionEvent({ token_hash: 'abc', type: 'email' });
		expect(await redirectOf(actions.default(event))).toEqual({
			status: 303,
			location: '/'
		});
		expect(verifyOtp).toHaveBeenCalledExactlyOnceWith({ type: 'email', token_hash: 'abc' });
	});

	it('returns 400 expired state with forgot-password retry when a reset link has expired or was used', async () => {
		const { event } = actionEvent(
			{ token_hash: 'abc', type: 'recovery' },
			{ message: 'Token has expired or is invalid' }
		);
		const result: unknown = await actions.default(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(400);
			expect(result.data).toEqual({
				expired: true,
				retry: { href: '/forgot-password', label: 'Request a new reset link' }
			});
		}
	});

	it('returns 400 expired state with login retry when a confirmation link has expired or was used', async () => {
		const { event } = actionEvent(
			{ token_hash: 'abc', type: 'email' },
			{ message: 'Token has expired or is invalid' }
		);
		const result: unknown = await actions.default(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(400);
			expect(result.data).toEqual({
				expired: true,
				retry: { href: '/login', label: 'Go to log in' }
			});
		}
	});

	it('checks nothing and returns 400 when form data has no token or an unknown type', async () => {
		const cases: Record<string, string>[] = [{ type: 'recovery' }, { token_hash: 'abc', type: 'invite' }, {}];
		for (const fields of cases) {
			const { event, verifyOtp } = actionEvent(fields);
			const result: unknown = await actions.default(event);
			expect(isActionFailure(result)).toBe(true);
			if (isActionFailure(result)) {
				expect(result.status).toBe(400);
				expect(result.data).toMatchObject({ expired: true });
			}
			expect(verifyOtp).not.toHaveBeenCalled();
		}
	});
});
