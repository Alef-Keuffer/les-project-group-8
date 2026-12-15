import { fail, redirect } from '@sveltejs/kit';
import { readField } from '#lib/form.ts';

type ConfirmType = 'recovery' | 'email';

type RetryLink = {
	href: string;
	label: string;
};

type ConfirmConfig = {
	landing: string;
	title: string;
	heading: string;
	description: string;
	submitLabel: string;
	submittingLabel: string;
	retry: RetryLink;
};

// Where each kind of emailed link lands once confirmed (US57, US58; ADR 0010).
const CONFIG: Record<ConfirmType, ConfirmConfig> = {
	recovery: {
		landing: '/reset-password',
		title: 'Reset your password',
		heading: 'Reset your password',
		description: 'Confirm your reset link to choose a new password.',
		submitLabel: 'Continue to reset your password',
		submittingLabel: 'Checking link…',
		retry: { href: '/forgot-password', label: 'Request a new reset link' }
	},
	email: {
		landing: '/',
		title: 'Confirm your email',
		heading: 'Confirm your email',
		description: 'Confirm your email address to finish signing in.',
		submitLabel: 'Confirm my email',
		submittingLabel: 'Confirming…',
		retry: { href: '/login', label: 'Go to log in' }
	}
};

function isConfirmType(value: string | null): value is ConfirmType {
	return value === 'recovery' || value === 'email';
}

// A fresh reset is asked for on the forgot-password page; a confirmation is resent from login.
function retryFor(type: string | null): RetryLink {
	return type === 'recovery' ? CONFIG.recovery.retry : CONFIG.email.retry;
}

/**
 * Renders a confirmation interstitial on GET without calling `verifyOtp`, so email link
 * prefetchers (e.g. Microsoft 365 Safe Links) do not burn the one-time token before the user clicks.
 */
export function load({ url }) {
	const tokenHash = url.searchParams.get('token_hash')?.trim() ?? '';
	const type = url.searchParams.get('type');

	if (tokenHash && isConfirmType(type)) {
		const { title, heading, description, submitLabel, submittingLabel, retry } = CONFIG[type];
		return {
			valid: true as const,
			tokenHash,
			type,
			title,
			heading,
			description,
			submitLabel,
			submittingLabel,
			retry
		};
	}

	return { valid: false as const, retry: retryFor(type) };
}

/**
 * Checks the `token_hash` submitted by the interstitial form with `verifyOtp`, which logs the
 * browser in so the link works on any device, unlike a PKCE code. A failed check shows the expired message.
 */
export const actions = {
	default: async ({ request, locals }) => {
		const form = await request.formData();
		const tokenHash = readField(form, 'token_hash').trim();
		const type = readField(form, 'type');

		if (tokenHash && isConfirmType(type)) {
			const { error } = await locals.supabase.auth.verifyOtp({ type, token_hash: tokenHash });
			if (!error) redirect(303, CONFIG[type].landing);
		}

		return fail(400, { expired: true as const, retry: retryFor(type) });
	}
};
