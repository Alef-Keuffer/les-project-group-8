import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import { RESET_SENT_MESSAGE } from '#lib/account.ts';
import LoginPage from '../login/+page.svelte';
import ForgotPasswordPage from '../forgot-password/+page.svelte';
import ResetPasswordPage from './+page.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('https://bets.example/login') } }));

const pageProps = (overrides: Record<string, unknown> = {}) =>
	({
		data: { loggedIn: false, user: null, canReset: false },
		form: null,
		params: {},
		...overrides
	}) as never;

describe('password reset pages rendering', () => {
	it('login page links to /forgot-password', () => {
		const { body } = render(LoginPage, { props: pageProps() });
		expect(body).toContain('href="/forgot-password"');
		expect(body).toContain('Forgot password?');
	});

	it('forgot-password page shows one email field, and shows the neutral message after submit', () => {
		const initial = render(ForgotPasswordPage, { props: pageProps() });
		expect(initial.body).toContain('<form');
		expect(initial.body).toContain('name="email"');
		expect(initial.body).not.toContain(RESET_SENT_MESSAGE);

		const submitted = render(ForgotPasswordPage, {
			props: pageProps({ form: { sent: true, message: RESET_SENT_MESSAGE } })
		});
		expect(submitted.body).toContain(RESET_SENT_MESSAGE);
		expect(submitted.body).not.toContain('<form');
	});

	it('reset-password page shows no form without a reset link, and shows the form with one', () => {
		const withoutLink = render(ResetPasswordPage, {
			props: pageProps({ data: { loggedIn: true, user: null, canReset: false } })
		});
		expect(withoutLink.body).toContain('Choose a new password');
		expect(withoutLink.body).not.toContain('<form');
		expect(withoutLink.body).not.toContain('name="password"');

		const withLink = render(ResetPasswordPage, {
			props: pageProps({
				data: { loggedIn: true, user: null, canReset: true },
				form: {
					error: 'Please fix the errors below.',
					fields: { password: 'Password must be at least 6 characters.' }
				}
			})
		});
		expect(withLink.body).toContain('<form');
		expect(withLink.body).toContain('name="password"');
		expect(withLink.body).toContain('Password must be at least 6 characters.');
	});
});
