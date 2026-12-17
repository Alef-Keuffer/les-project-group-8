import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ResendEmail from './ResendEmail.svelte';
import { finishSubmit, submittedAction } from './form-actions.mock.ts';

vi.mock('$app/forms', () => import('./form-actions.mock.ts'));

describe('ResendEmail', () => {
	it('posts the address to the resend action, disabled while sending (58.5)', async () => {
		const screen = await render(ResendEmail, { email: 'ana@example.com' });
		expect(screen.container.querySelector<HTMLInputElement>('input[name="email"]')?.value).toBe(
			'ana@example.com'
		);

		await screen.getByRole('button', { name: 'Resend email' }).click();
		expect(submittedAction).toHaveBeenLastCalledWith('?/resend');
		await expect.element(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();

		await finishSubmit('success');
		await expect.element(screen.getByRole('button', { name: 'Resend email' })).toBeEnabled();
	});

	it('says a new email was sent only once it was', async () => {
		const before = await render(ResendEmail, { email: 'ana@example.com' });
		await expect.element(before.getByText('We sent a new email.')).not.toBeInTheDocument();
		before.unmount();

		const after = await render(ResendEmail, { email: 'ana@example.com', resent: true });
		await expect.element(after.getByRole('status')).toHaveTextContent('We sent a new email.');
	});
});
