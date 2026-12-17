import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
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
	status: 'OPEN' as const,
	canDelete: true
};

describe('ManagePool', () => {
	it('keeps Edit pool folded until asked, then offers the current pool details and deadline', async () => {
		const screen = await render(ManagePool, openPool);
		await expect.element(screen.getByLabelText('Name')).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Description (optional)')).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Deadline')).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Listed')).not.toBeInTheDocument();

		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await expect.element(screen.getByLabelText('Name')).toHaveValue('Weekend derby');
		await expect.element(screen.getByLabelText('Description (optional)')).toHaveValue('Match picks');
		await expect.element(screen.getByLabelText('Deadline')).toHaveValue(toLocalInput(deadline));
		await expect.element(screen.getByLabelText('Listed')).toBeChecked();
	});

	it('discards unsaved edits and focuses Edit pool on Cancel', async () => {
		const screen = await render(ManagePool, openPool);
		const edit = screen.getByRole('button', { name: 'Edit pool' });
		await edit.click();
		await screen.getByLabelText('Name').fill('Unsaved derby');
		await screen.getByRole('form', { name: 'Edit pool details' }).getByRole('button', { name: 'Cancel' }).click();
		await expect.element(edit).toHaveFocus();
		await expect.element(screen.getByLabelText('Name')).not.toBeInTheDocument();
		await edit.click();
		await expect.element(screen.getByLabelText('Name')).toHaveValue(openPool.name);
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
		await screen.getByRole('form', { name: 'Edit pool details' }).getByRole('button', { name: 'Cancel' }).click();
		await expect.element(screen.getByText('Deadline must be in the future.')).not.toBeInTheDocument();
		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await expect.element(screen.getByLabelText('Deadline')).toHaveValue(toLocalInput(deadline));
	});

	it('closes picking only through the confirm step, which Cancel leaves (45.3, 45.4)', async () => {
		const screen = await render(ManagePool, openPool);
		const close = screen.getByRole('button', { name: 'Close picking now' });
		await close.click();
		await expect.element(close).toHaveAttribute('aria-expanded', 'true');
		const confirm = screen.getByRole('form', { name: 'Close picking now?' });
		await confirm.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(confirm).not.toBeInTheDocument();
		await expect.element(close).toHaveAttribute('aria-expanded', 'false');
		await expect.element(close).toHaveFocus();

		await close.click();
		await confirm.getByRole('button', { name: 'Confirm close' }).click();
		await expect.element(confirm.getByRole('button', { name: 'Confirm close' })).toBeDisabled();
		await finishSubmit('success', () => screen.rerender({ status: 'CLOSED' }));
		await expect.element(confirm).not.toBeInTheDocument();
		await expect.element(screen.getByText('Picking closed', { exact: true })).toBeVisible();
	});

	it('locks picks only through the confirm step, which Cancel leaves (46.3)', async () => {
		const screen = await render(ManagePool, openPool);
		const lock = screen.getByRole('button', { name: 'Lock picks now' });
		await lock.click();
		await expect.element(lock).toHaveAttribute('aria-expanded', 'true');
		const confirm = screen.getByRole('form', { name: 'Lock picks now?' });
		await confirm.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(confirm).not.toBeInTheDocument();
		await expect.element(lock).toHaveAttribute('aria-expanded', 'false');
		await expect.element(lock).toHaveFocus();

		await lock.click();
		await confirm.getByRole('button', { name: 'Confirm lock' }).click();
		await expect.element(confirm.getByRole('button', { name: 'Confirm lock' })).toBeDisabled();
		await finishSubmit('success', () => screen.rerender({ status: 'LOCKED' }));
		await expect.element(confirm).not.toBeInTheDocument();
		await expect.element(screen.getByText('Picks locked', { exact: true })).toBeVisible();
	});

	it('dismisses the picking overlay on Escape or when focus moves outside Picking', async () => {
		const screen = await render(ManagePool, openPool);
		const close = screen.getByRole('button', { name: 'Close picking now' });
		const edit = screen.getByRole('button', { name: 'Edit pool' });
		const confirm = screen.getByRole('form', { name: 'Close picking now?' });

		await close.click();
		await userEvent.keyboard('{Escape}');
		await expect.element(confirm).not.toBeInTheDocument();
		await expect.element(close).toHaveFocus();

		await close.click();
		(edit.element() as HTMLButtonElement).focus();
		await expect.element(confirm).not.toBeInTheDocument();
		await expect.element(edit).toHaveFocus();
	});

	it('lets the Creator edit or clear the lock time while Locked and still close picking early (46.5, 46.7)', async () => {
		const lockAt = '2030-06-14T12:30:00.000Z';
		const screen = await render(ManagePool, { ...openPool, lockAt, status: 'LOCKED' as const });
		await expect.element(screen.getByRole('button', { name: 'Lock picks now' })).not.toBeInTheDocument();
		await expect.element(screen.getByText('Picks locked', { exact: true })).toBeVisible();
		await expect.element(screen.getByRole('button', { name: 'Close picking now' })).toBeVisible();

		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await expect.element(screen.getByLabelText('Pick lock (optional)')).toHaveValue(toLocalInput(lockAt));
		await screen.getByRole('button', { name: 'Clear lock' }).click();
		await expect.element(screen.getByLabelText('Pick lock (optional)')).toHaveValue('');
	});

	it('shows the lock_at field error when lock time is later than the deadline (46.2)', async () => {
		const screen = await render(ManagePool, {
			...openPool,
			form: {
				action: 'updatePool',
				error: 'Please fix the errors below.',
				fields: { lock_at: 'Pick lock must be no later than the deadline.' },
				values: { lock_at: '2030-06-16T12:30:00.000Z' }
			}
		});
		await expect.element(screen.getByText('Pick lock must be no later than the deadline.')).toBeVisible();
	});

	it('shows a Closed Pool’s deadline read-only, with no way to reopen it, while allowing details edits (45.5, 49.1)', async () => {
		const screen = await render(ManagePool, {
			...openPool,
			listed: false,
			status: 'CLOSED'
		});
		await expect.element(screen.getByRole('button', { name: 'Close picking now' })).not.toBeInTheDocument();
		await expect.element(screen.getByText('Picking closed', { exact: true })).toBeVisible();
		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await expect.element(screen.getByText(formatDeadline(deadline))).toBeVisible();
		await expect.element(screen.getByText('A closed pool never reopens.')).toBeVisible();
		await expect.element(screen.getByLabelText('Deadline')).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Name')).toHaveValue('Weekend derby');
		await expect.element(screen.getByLabelText('Description (optional)')).toHaveValue('Match picks');
		await expect.element(screen.getByLabelText('Listed')).not.toBeChecked();
		await expect.element(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
	});

	it('shows a Resolved Pool’s deadline and lock time read-only and hides Close picking now (46.8, 54.4)', async () => {
		const lockAt = '2030-06-14T12:30:00.000Z';
		const screen = await render(ManagePool, {
			...openPool,
			lockAt,
			status: 'RESOLVED'
		});
		await expect.element(screen.getByRole('button', { name: 'Lock picks now' })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Close picking now' })).not.toBeInTheDocument();
		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await expect.element(screen.getByLabelText('Deadline')).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Pick lock (optional)')).not.toBeInTheDocument();
		await expect.element(screen.getByText('A closed pool never reopens.')).toBeVisible();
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

	it('offers Pick visibility and the reveal time in its own Edit pool block (48.1)', async () => {
		const screen = await render(ManagePool, openPool);
		await screen.getByRole('button', { name: 'Edit pool' }).click();
		const visibility = screen.getByLabelText('Pick visibility');
		await expect.element(visibility).toHaveValue('at_pool_deadline');
		await expect.element(screen.getByLabelText('Reveal time')).not.toBeInTheDocument();
		await visibility.selectOptions('at_reveal_time');
		await expect.element(screen.getByLabelText('Reveal time')).toBeVisible();
	});

	it('shows a Pool stored with the Bet deadline as the Pool deadline (#622)', async () => {
		const screen = await render(ManagePool, { ...openPool, pickVisibility: 'at_bet_deadline' });
		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await expect.element(screen.getByLabelText('Pick visibility')).toHaveValue('at_pool_deadline');
	});

	it('shows stored Pick visibility and reveal time, keeping microseconds untouched when editing another field (48.5)', async () => {
		const revealAt = '2030-06-15T13:30:12.345678Z';
		const screen = await render(ManagePool, {
			...openPool,
			status: 'CLOSED',
			pickVisibility: 'at_reveal_time',
			revealAt
		});
		await screen.getByRole('button', { name: 'Edit pool' }).click();
		await expect.element(screen.getByLabelText('Pick visibility')).toHaveValue('at_reveal_time');
		await expect.element(screen.getByLabelText('Reveal time')).toHaveValue(toLocalInput(revealAt));
		const nameInput = screen.getByLabelText('Name').element() as HTMLInputElement;
		const posted = new FormData(nameInput.form!);
		expect(posted.get('pick_visibility')).toBe('at_reveal_time');
		expect(posted.get('reveal_at')).toBe(revealAt);
	});

	it('offers Reveal now only when a closed Bet is unrevealed, behind its confirm step (48.5)', async () => {
		const screen = await render(ManagePool, {
			...openPool,
			status: 'CLOSED',
			hasUnrevealedClosedBets: true
		});
		const reveal = screen.getByRole('button', { name: 'Reveal now' });
		await reveal.click();
		const confirm = screen.getByRole('form', { name: 'Reveal now?' });
		await expect.element(confirm).toHaveAttribute('action', '?/revealNow');
		await expect
			.element(screen.getByText(/Every closed bet's picks and results become public now/))
			.toBeVisible();
		await confirm.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(confirm).not.toBeInTheDocument();
		await expect.element(reveal).toHaveFocus();

		await reveal.click();
		await confirm.getByRole('button', { name: 'Confirm reveal' }).click();
		await expect.element(confirm.getByRole('button', { name: 'Confirm reveal' })).toBeDisabled();
		await finishSubmit('success', () =>
			screen.rerender({ ...openPool, status: 'CLOSED', hasUnrevealedClosedBets: false })
		);
		await expect.element(confirm).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Reveal now' })).not.toBeInTheDocument();
	});

	it('shows no Reveal now when every closed Bet is already revealed', async () => {
		const screen = await render(ManagePool, { ...openPool, status: 'CLOSED' });
		await expect.element(screen.getByRole('button', { name: 'Reveal now' })).not.toBeInTheDocument();
	});

	it('asks for confirmation before deleting and returns focus on Cancel (52.1, 52.3)', async () => {
		const screen = await render(ManagePool, openPool);
		const deleteButton = screen.getByRole('button', { name: 'Delete pool' });
		const confirmation = screen.getByRole('form', { name: 'Confirm pool deletion' });
		await expect.element(confirmation).not.toBeInTheDocument();
		await deleteButton.click();
		await expect.element(confirmation).toBeVisible();
		await expect.element(confirmation.getByText('This will permanently delete the pool and all its bets, outcomes, and picks.')).toBeVisible();
		const cancel = confirmation.getByRole('button', { name: 'Cancel' });
		await expect.element(cancel).toHaveFocus();
		await expect.element(cancel).toHaveAttribute('type', 'button');
		await cancel.click();
		await expect.element(confirmation).not.toBeInTheDocument();
		await expect.element(deleteButton).toHaveFocus();
	});

	it('lets the Creator delete a Closed Pool when it has no resolved Bet', async () => {
		const screen = await render(ManagePool, { ...openPool, status: 'CLOSED' });
		await expect.element(screen.getByRole('button', { name: 'Delete pool' })).toBeVisible();
	});

	it.each([false, undefined])('hides deletion when eligibility is %s (52.4)', async (canDelete) => {
		const screen = await render(ManagePool, { ...openPool, canDelete });
		await expect.element(screen.getByRole('button', { name: 'Delete pool' })).not.toBeInTheDocument();
	});

	it('blocks duplicate deletion and refreshes the pool when the API refuses', async () => {
		invalidateAll.mockClear();
		const screen = await render(ManagePool, openPool);
		await screen.getByRole('button', { name: 'Delete pool' }).click();
		const confirmation = screen.getByRole('form', { name: 'Confirm pool deletion' });
		await expect.element(confirmation).toHaveAttribute('action', '?/deletePool');
		await confirmation.getByRole('button', { name: 'Confirm deletion' }).click();
		await expect.element(confirmation.getByRole('button', { name: 'Deleting…' })).toBeDisabled();
		await expect.element(confirmation.getByRole('button', { name: 'Cancel' })).toBeDisabled();
		await finishSubmit('failure', () =>
			screen.rerender({
				canDelete: false,
				form: { action: 'deletePool', error: 'This pool has a resolved bet.' }
			})
		);
		await expect.element(confirmation).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Delete pool' })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('alert')).toHaveTextContent('This pool has a resolved bet.');
		expect(invalidateAll).toHaveBeenCalledOnce();
	});
});
