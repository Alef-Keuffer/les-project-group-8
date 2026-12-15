import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import ConfirmPage from './+page.svelte';

const pageProps = (overrides: Record<string, unknown> = {}) =>
	({
		data: {
			valid: true,
			tokenHash: 'tok-123',
			type: 'recovery',
			title: 'Reset your password',
			heading: 'Reset your password',
			description: 'Confirm your reset link to choose a new password.',
			submitLabel: 'Continue to reset your password',
			submittingLabel: 'Checking link…',
			retry: { href: '/forgot-password', label: 'Request a new reset link' }
		},
		form: null,
		params: {},
		...overrides
	}) as never;

describe('/auth/confirm page rendering', () => {
	it('renders the interstitial POST form with hidden token_hash and type when valid', () => {
		const { body } = render(ConfirmPage, { props: pageProps() });
		expect(body).toContain('<form method="POST"');
		expect(body).toContain('name="token_hash"');
		expect(body).toContain('value="tok-123"');
		expect(body).toContain('name="type"');
		expect(body).toContain('value="recovery"');
		expect(body).toContain('Continue to reset your password');
		expect(body).not.toContain('This link has expired or was already used');
	});

	it('renders the expired card with the retry link when GET params are invalid', () => {
		const { body } = render(ConfirmPage, {
			props: pageProps({
				data: {
					valid: false,
					retry: { href: '/forgot-password', label: 'Request a new reset link' }
				}
			})
		});
		expect(body).toContain('This link has expired or was already used');
		expect(body).toContain('href="/forgot-password"');
		expect(body).toContain('Request a new reset link');
		expect(body).not.toContain('<form');
	});

	it('renders the expired card with form.retry after a failed POST', () => {
		const { body } = render(ConfirmPage, {
			props: pageProps({
				form: {
					expired: true,
					retry: { href: '/login', label: 'Go to log in' }
				}
			})
		});
		expect(body).toContain('This link has expired or was already used');
		expect(body).toContain('href="/login"');
		expect(body).toContain('Go to log in');
		expect(body).not.toContain('<form');
	});
});
