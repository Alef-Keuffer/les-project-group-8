// Account rules shared by server actions, hooks and forms.

/** Same as the `users_name_valid` CHECK in migration 003a, which is only a backstop. */
export const NAME_MAX = 80;
/** Supabase Auth's default minimum. */
export const PASSWORD_MIN = 6;
/** Neutral confirmation shown on forgot-password for any address (US57, Q5). */
export const RESET_SENT_MESSAGE = 'If an Account exists for that address, we sent a link.';

/** Shown after sign-up for a new address and a used one alike (US58, 58.1, 58.2). */
export const CHECK_INBOX_MESSAGE =
	'Check your inbox (if you already have an Account, log in or reset your password)';

/** Checks a password against the shared minimum length; returns an error message or null. */
export function validatePassword(password: string): string | null {
	if (password.length < PASSWORD_MIN) {
		return `Password must be at least ${PASSWORD_MIN} characters.`;
	}
	return null;
}

/** How long after opening a reset link its session may still choose a new password (US57, 57.8). */
export const RESET_WINDOW_SECONDS = 60 * 60;

const RECOVERY_AMR_METHODS = new Set(['recovery', 'otp']);

/**
 * When the verified JWT claims' session was started by a password-reset link (`verifyOtp` with
 * `type: 'recovery'`), in Unix seconds; null for any other session. GoTrue records `verifyOtp`
 * sessions under `amr` method `'otp'` (and `'recovery'` in other flows) with the timestamp in
 * Unix seconds, kept through every refresh so this dates the link, not the latest token.
 */
export function recoveryStartedAt(claims: { amr?: unknown } | null | undefined): number | null {
	if (!Array.isArray(claims?.amr)) return null;
	for (const entry of claims.amr) {
		if (
			typeof entry === 'object' &&
			entry !== null &&
			'method' in entry &&
			typeof entry.method === 'string' &&
			RECOVERY_AMR_METHODS.has(entry.method) &&
			'timestamp' in entry &&
			typeof entry.timestamp === 'number'
		) {
			return entry.timestamp;
		}
	}
	return null;
}

/** True while a session from a reset link, started at `startedAt`, may still choose a new password. */
export function inResetWindow(startedAt: number | null, now = Date.now() / 1000): boolean {
	return startedAt !== null && now - startedAt < RESET_WINDOW_SECONDS;
}
