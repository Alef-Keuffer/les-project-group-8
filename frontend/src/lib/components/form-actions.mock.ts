import { vi } from 'vitest';

// Stands in for `$app/forms` and `$app/navigation` in component tests:
// a submit stays pending until the test calls `finishSubmit`.
type SubmitArgs = { formData: FormData; formElement: HTMLFormElement; cancel: () => void };
let pendingSubmit: ((opts: { update: () => Promise<void>; result: { type: string; data?: Record<string, unknown> } }) => Promise<void>) | undefined;

export const invalidateAll = vi.fn();
export const submittedAction = vi.fn();
export const submittedFormData = vi.fn();

export function enhance(form: HTMLFormElement, submit: (args: SubmitArgs) => typeof pendingSubmit) {
	const onSubmit = (event: SubmitEvent) => {
		event.preventDefault();
		const formData = new FormData(form);
		let canceled = false;
		const callback = submit({ formData, formElement: form, cancel: () => { canceled = true; } });
		if (!canceled) {
			submittedAction(form.getAttribute('action'));
			submittedFormData(formData);
			pendingSubmit = callback;
		}
	};
	form.addEventListener('submit', onSubmit);
	return { destroy: () => form.removeEventListener('submit', onSubmit) };
}

export async function finishSubmit(
	type: 'success' | 'failure',
	update: () => Promise<void> = async () => {},
	data?: Record<string, unknown>
) {
	await pendingSubmit?.({ update, result: { type, data } });
}
