import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { formatDeadline, toLocalInput } from '#lib/format.ts';
import ManagePool from './ManagePool.svelte';
import { finishSubmit, invalidateAll } from './form-actions.mock.ts';

vi.mock('$app/forms', () => import('./form-actions.mock.ts'));
vi.mock('$app/navigation', () => import('./form-actions.mock.ts'));

const deadline = '2030-06-15T12:30:00.000Z';
const openPool = {
	name: 'Weekend derby',
	description: 'Match picks',
	listed: true,
	deadline,
	status: 'OPEN' as const
};

describe('ManagePool', () => {
	it('keeps Edit pool folded until asked, then offers the current pool details and deadline', async () => {
		const screen = await render(ManagePool, openPool);
		await expect.element(screen.getByLabelText('Name')).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Description (optional)')).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Deadline')).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Pick visibility')).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Listed')).not.toBeInTheDocument();

		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await expect.element(screen.getByLabelText('Name')).toHaveValue('Weekend derby');
		await expect.element(screen.getByLabelText('Description (optional)')).toHaveValue('Match picks');
		await expect.element(screen.getByLabelText('Deadline')).toHaveValue(toLocalInput(deadline));
		await expect.element(screen.getByLabelText('Pick visibility')).toHaveValue('at_bet_deadline');
		await expect.element(screen.getByLabelText('Listed')).toBeChecked();
	});

	it('offers current Pick visibility and reveal time in its own block (48.1)', async () => {
		const revealAt = '2031-01-01T12:00:00.000Z';
		const screen = await render(ManagePool, {
			...openPool,
			pickVisibility: 'at_reveal_time',
			revealAt
		});
		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await expect.element(screen.getByLabelText('Pick visibility')).toHaveValue('at_reveal_time');
		await expect.element(screen.getByLabelText('Reveal time')).toHaveValue(toLocalInput(revealAt));
	});

	it('keeps the exact stored reveal time when editing another field after Reveal now (48.5)', async () => {
		const revealAt = '2030-06-15T13:30:12.345678Z';
		const screen = await render(ManagePool, {
			...openPool,
			status: 'CLOSED',
			pickVisibility: 'at_reveal_time',
			revealAt
		});
		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await expect.element(screen.getByLabelText('Reveal time')).toBeVisible();
		const nameInput = screen.getByLabelText('Name').element() as HTMLInputElement;
		const posted = new FormData(nameInput.form!);
		expect(posted.get('pick_visibility')).toBe('at_reveal_time');
		expect(posted.get('reveal_at')).toBe(revealAt);
	});

	it('reveals now only through the confirm step, which Cancel leaves (48.5)', async () => {
		const screen = await render(ManagePool, {
			...openPool,
			status: 'CLOSED',
			hasUnrevealedClosedBets: true
		});
		await screen.getByRole('button', { name: 'Reveal now' }).click();
		const confirm = screen.getByRole('form', { name: 'Reveal now?' });
		await expect.element(screen.getByText(/Every closed bet's picks and results become public now/)).toBeVisible();
		await confirm.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(confirm).not.toBeInTheDocument();

		await screen.getByRole('button', { name: 'Reveal now' }).click();
		await confirm.getByRole('button', { name: 'Confirm reveal' }).click();
		await expect.element(confirm.getByRole('button', { name: 'Confirm reveal' })).toBeDisabled();
		await finishSubmit('success');
		await expect.element(confirm).not.toBeInTheDocument();
	});

	it('does not offer Reveal now when no closed Bet is unrevealed', async () => {
		const screen = await render(ManagePool, openPool);
		await expect.element(screen.getByRole('button', { name: 'Reveal now' })).not.toBeInTheDocument();
	});

	it('disables Save while saving, then folds Edit pool and says it saved (45.1)', async () => {
		const screen = await render(ManagePool, openPool);
		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await screen.getByRole('button', { name: 'Save changes' }).click();
		await expect.element(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
		await finishSubmit('success', () => screen.rerender({ form: { action: 'updatePool', saved: true } }));
		await expect.element(screen.getByLabelText('Deadline')).not.toBeInTheDocument();
		await expect.element(screen.getByRole('status')).toHaveTextContent('Changes saved.');
	});

	it('keeps a refused deadline open with its error, and reloads the Pool (45.2)', async () => {
		const past = '2020-01-01T12:00:00.000Z';
		const screen = await render(ManagePool, openPool);
		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await screen.getByRole('button', { name: 'Save changes' }).click();
		await finishSubmit('failure', () =>
			screen.rerender({
				form: { action: 'updatePool', fields: { deadline: 'Deadline must be in the future.' }, values: { deadline: past } }
			})
		);
		await expect.element(screen.getByLabelText('Deadline')).toHaveValue(toLocalInput(past));
		await expect.element(screen.getByText('Deadline must be in the future.')).toBeVisible();
		expect(invalidateAll).toHaveBeenCalled();
	});

	it('closes picking only through the confirm step, which Cancel leaves (45.3, 45.4)', async () => {
		const screen = await render(ManagePool, openPool);
		await screen.getByRole('button', { name: 'Close picking now' }).click();
		const confirm = screen.getByRole('form', { name: 'Close picking now?' });
		await confirm.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(confirm).not.toBeInTheDocument();

		await screen.getByRole('button', { name: 'Close picking now' }).click();
		await confirm.getByRole('button', { name: 'Confirm close' }).click();
		await expect.element(confirm.getByRole('button', { name: 'Confirm close' })).toBeDisabled();
		await finishSubmit('success');
		await expect.element(confirm).not.toBeInTheDocument();
	});

	it('shows a Closed Pool’s deadline read-only, with no way to reopen it, while allowing details edits (45.5, 49.1)', async () => {
		const screen = await render(ManagePool, {
			name: 'Weekend derby',
			description: 'Match picks',
			listed: false,
			deadline,
			status: 'CLOSED'
		});
		await expect.element(screen.getByRole('button', { name: 'Close picking now' })).not.toBeInTheDocument();
		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await expect.element(screen.getByText(formatDeadline(deadline))).toBeVisible();
		await expect.element(screen.getByText('A closed pool never reopens.')).toBeVisible();
		await expect.element(screen.getByLabelText('Deadline')).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Name')).toHaveValue('Weekend derby');
		await expect.element(screen.getByLabelText('Description (optional)')).toHaveValue('Match picks');
		await expect.element(screen.getByLabelText('Listed')).not.toBeChecked();
		await expect.element(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
	});

	it('shows how many Bets await resolution when above zero (54.1)', async () => {
		const screen = await render(ManagePool, { ...openPool, status: 'CLOSED', awaitingResolutionCount: 1 });
		await expect.element(screen.getByText('1 bet awaits resolution', { exact: true })).toBeVisible();

		await screen.rerender({ ...openPool, status: 'CLOSED', awaitingResolutionCount: 3 });
		await expect.element(screen.getByText('3 bets await resolution', { exact: true })).toBeVisible();

		await screen.rerender({ ...openPool, status: 'RESOLVED', awaitingResolutionCount: 0 });
		await expect.element(screen.getByText(/await.*resolution/i)).not.toBeInTheDocument();
	});

	it('shows the create form errors and keeps edited values when name or description is refused', async () => {
		const screen = await render(ManagePool, openPool);
		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await screen.getByRole('button', { name: 'Save changes' }).click();
		await finishSubmit('failure', () =>
			screen.rerender({
				form: {
					action: 'updatePool',
					error: 'Please fix the errors below.',
					fields: {
						name: 'Name cannot be empty.',
						description: 'Description must be at most 500 characters.'
					},
					values: {
						name: '',
						description: 'Too long',
						listed: false,
						deadline
					}
				}
			})
		);
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Please fix the errors below.');
		await expect.element(screen.getByLabelText('Name')).toHaveValue('');
		await expect.element(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
		await expect.element(screen.getByText('Name cannot be empty.')).toBeVisible();
		await expect.element(screen.getByLabelText('Description (optional)')).toHaveValue('Too long');
		await expect.element(screen.getByLabelText('Description (optional)')).toHaveAttribute('aria-invalid', 'true');
		await expect.element(screen.getByText('Description must be at most 500 characters.')).toBeVisible();
		await expect.element(screen.getByLabelText('Listed')).not.toBeChecked();
	});

	it('shows why the API refused a change', async () => {
		const error = 'This pool is closed, and a closed pool never reopens.';
		const screen = await render(ManagePool, { ...openPool, form: { action: 'closePicking', error } });
		await expect.element(screen.getByRole('alert')).toHaveTextContent(error);
	});
});
