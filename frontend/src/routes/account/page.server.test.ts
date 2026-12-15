import { isActionFailure, isRedirect, type Cookies } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, updateCurrentUser } from '#lib/server/api.ts';
import { actions } from './+page.server.ts';

vi.mock(import('#lib/server/api.ts'), async (importOriginal) => ({
	...(await importOriginal()),
	updateCurrentUser: vi.fn()
}));

const session = { access_token: 'test-token' };
const currentUser = { id: 'u1', name: 'Ana', confirm_before_resolution: true };

function accountEvent(
	entries: Record<string, string>,
	currentSession: { access_token: string } | null = session
) {
	const formData = new FormData();
	for (const [key, value] of Object.entries(entries)) {
		formData.set(key, value);
	}
	const signOut = vi.fn().mockResolvedValue({ error: null });
	const locals = {
		session: currentSession,
		supabase: { auth: { signOut } }
	} as unknown as App.Locals;
	const deleteCookie = vi.fn();
	const cookies = {
		getAll: () => [{ name: 'sb-test-auth-token' }],
		delete: deleteCookie
	} as unknown as Cookies;
	return {
		event: {
			request: { formData: async () => formData } as unknown as Request,
			locals,
			cookies,
			url: new URL('https://bets.example/account')
		} as unknown as Parameters<typeof actions.confirmBeforeResolution>[0],
		locals,
		signOut
	};
}

describe('Account page rename action', () => {
	beforeEach(() => {
		vi.resetAllMocks();
	});

	it('updates the display name via PATCH /me and redirects to /account', async () => {
		vi.mocked(updateCurrentUser).mockResolvedValueOnce({ ...currentUser, name: 'Ana Silva' });
		const { event } = accountEvent({ name: '  Ana Silva  ' });
		try {
			await actions.rename(event);
			expect.unreachable('Expected redirect to /account');
		} catch (err) {
			expect(isRedirect(err)).toBe(true);
			if (isRedirect(err)) {
				expect(err.status).toBe(303);
				expect(err.location).toBe('/account');
			}
		}
		expect(updateCurrentUser).toHaveBeenCalledWith({ name: 'Ana Silva' }, session.access_token);
	});

	it('rejects an empty name without calling the API', async () => {
		const { event } = accountEvent({ name: '   ' });
		const result = await actions.rename(event);
		expect(updateCurrentUser).not.toHaveBeenCalled();
		expect(isActionFailure(result)).toBe(true);
		expect(result.status).toBe(400);
		expect(result.data).toEqual({
			action: 'rename',
			error: 'Name cannot be empty.',
			values: { name: '' }
		});
	});
});

describe('Account page confirmBeforeResolution action', () => {
	beforeEach(() => {
		vi.resetAllMocks();
	});

	it('redirects unauthenticated visitors to login', async () => {
		const { event } = accountEvent({}, null);
		try {
			await actions.confirmBeforeResolution(event);
			expect.unreachable('Expected login redirect');
		} catch (err) {
			expect(isRedirect(err)).toBe(true);
			if (isRedirect(err)) {
				expect(err.status).toBe(303);
				expect(err.location).toBe('/login?redirectTo=%2Faccount');
			}
		}
		expect(updateCurrentUser).not.toHaveBeenCalled();
	});

	it.each<{ label: string; entries: Record<string, string>; expected: boolean }>([
		{ label: 'on', entries: { confirm_before_resolution: 'on' }, expected: true },
		{ label: 'off', entries: {}, expected: false }
	])('saves confirm_before_resolution=$label via PATCH /me', async ({ entries, expected }) => {
		vi.mocked(updateCurrentUser).mockResolvedValueOnce({
			...currentUser,
			confirm_before_resolution: expected
		});
		const { event } = accountEvent(entries);
		const result = await actions.confirmBeforeResolution(event);
		expect(updateCurrentUser).toHaveBeenCalledWith(
			{ confirm_before_resolution: expected },
			session.access_token
		);
		expect(result).toEqual({
			action: 'confirmBeforeResolution',
			saved: true
		});
	});

	it('clears session and redirects to login on 401', async () => {
		vi.mocked(updateCurrentUser).mockRejectedValueOnce(new ApiError('Expired', 401));
		const { event, locals, signOut } = accountEvent({});
		try {
			await actions.confirmBeforeResolution(event);
			expect.unreachable('Expected login redirect');
		} catch (err) {
			expect(isRedirect(err)).toBe(true);
			if (isRedirect(err)) {
				expect(err.status).toBe(303);
				expect(err.location).toBe('/login?redirectTo=%2Faccount');
			}
		}
		expect(locals.session).toBeNull();
		expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
	});

	it('returns an action failure without unsaved values when the API returns 400 or 502', async () => {
		vi.mocked(updateCurrentUser).mockRejectedValueOnce(new ApiError('Invalid setting', 400));
		const { event: badRequestEvent } = accountEvent({});
		const badRequest = await actions.confirmBeforeResolution(badRequestEvent);
		expect(isActionFailure(badRequest)).toBe(true);
		if (isActionFailure(badRequest)) {
			expect(badRequest.status).toBe(400);
			expect(badRequest.data).toEqual({
				action: 'confirmBeforeResolution',
				error: 'Invalid setting'
			});
		}

		vi.mocked(updateCurrentUser).mockRejectedValueOnce(new ApiError('Server error', 502));
		const { event: serverErrorEvent } = accountEvent({});
		const serverError = await actions.confirmBeforeResolution(serverErrorEvent);
		expect(isActionFailure(serverError)).toBe(true);
		if (isActionFailure(serverError)) {
			expect(serverError.status).toBe(502);
			expect(serverError.data).toEqual({
				action: 'confirmBeforeResolution',
				error: 'Server error'
			});
		}
	});
});
