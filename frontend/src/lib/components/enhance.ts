import type { SubmitFunction } from '$app/forms';
import { invalidateAll } from '$app/navigation';

/**
 * Disables form actions while running and reloads route data if the action fails, since a refusal can
 * mean the page is out of date; `onSuccess` runs after a successful one.
 */
export function enhanceReloadOnFailure(
	setSubmitting: (submitting: boolean) => void,
	onSuccess?: () => void
): SubmitFunction {
	return () => {
		setSubmitting(true);
		return async ({ update, result }) => {
			try {
				await update();
				if (result.type === 'failure') {
					await invalidateAll();
				} else if (result.type === 'success') {
					onSuccess?.();
				}
			} finally {
				setSubmitting(false);
			}
		};
	};
}
