import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { Bet } from '#lib/types.ts';
import { toLocalInput } from '#lib/format.ts';
import EditBetControl from './EditBetControl.svelte';
import { finishSubmit, invalidateAll } from './form-actions.mock.ts';

const page = vi.hoisted(() => ({
	data: {} as Record<string, unknown>,
	form: null as Record<string, unknown> | null
}));
vi.mock('$app/state', () => ({ page }));
vi.mock('$app/forms', () => import('./form-actions.mock.ts'));
vi.mock('$app/navigation', () => import('./form-actions.mock.ts'));

const creator = { id: 'u1', name: 'Ana' };
const editableBet: Bet = {
	id: 'b1',
	pool_id: 'p1',
	statement: 'Who wins?',
	answer_type: 'choice',
	presentation: 'dropdown',
	resolution: null,
	revealed: false,
	options: [
		{ id: 'o1', label: 'Porto' },
		{ id: 'o2', label: 'Benfica' },
		{ id: 'o3', label: 'Draw' }
	],
	lock_at: null,
	deadline: null,
	effective_lock_at: '',
	effective_deadline: '',
	status: 'OPEN',
	created_at: '',
	pick_count: 0
};

describe('EditBetControl', () => {
	beforeEach(() => {
		page.data = { user: creator, pool: { creator } };
		page.form = null;
		invalidateAll.mockClear();
	});

	it('pre-populates every field and leaves all editable when pick_count is 0 (50.1)', async () => {
		const screen = await render(EditBetControl, { bet: editableBet });

		const editButton = screen.getByRole('button', { name: 'Edit' });
		await expect.element(editButton).toHaveAttribute('aria-expanded', 'false');
		await editButton.click();
		await expect.element(editButton).toHaveAttribute('aria-expanded', 'true');

		await expect.element(screen.getByLabelText('Bet statement')).toHaveValue('Who wins?');
		await expect.element(screen.getByRole('radio', { name: 'Multiple choice' })).toBeChecked();
		await expect.element(screen.getByRole('radio', { name: 'Multiple choice' })).toBeEnabled();
		await expect.element(screen.getByRole('radio', { name: 'Free text' })).toBeEnabled();
		await expect.element(screen.getByLabelText('Option 1')).toHaveValue('Porto');
		await expect.element(screen.getByLabelText('Option 1')).toBeEnabled();
		await expect.element(screen.getByLabelText('Option 3')).toHaveValue('Draw');
		await expect.element(screen.getByRole('button', { name: '+ Add option' })).toBeVisible();
		await expect.element(screen.getByRole('button', { name: 'Remove' }).first()).toBeVisible();
		await expect.element(screen.getByRole('radio', { name: 'Dropdown' })).toBeChecked();
		await expect.element(screen.getByText(/so far\./)).not.toBeInTheDocument();

		await screen.getByRole('button', { name: 'Save changes' }).click();
		await expect.element(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
		await finishSubmit('success');
		await expect.element(screen.getByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
		expect(invalidateAll).not.toHaveBeenCalled();
	});

	it('closes on Cancel and reloads route data when an edit submission fails', async () => {
		const screen = await render(EditBetControl, { bet: editableBet });
		await screen.getByRole('button', { name: 'Edit' }).click();
		await screen.getByRole('button', { name: 'Save changes' }).click();
		await finishSubmit('failure');
		expect(invalidateAll).toHaveBeenCalledOnce();
		await expect.element(screen.getByRole('button', { name: 'Save changes' })).toBeVisible();

		await screen.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(screen.getByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
	});

	it('shows Pick count and hides answer type and options when the Bet has Picks (50.2)', async () => {
		const screen = await render(EditBetControl, { bet: { ...editableBet, pick_count: 3 } });
		await screen.getByRole('button', { name: 'Edit' }).click();

		await expect
			.element(screen.getByText('3 picks so far. Only the statement, presentation and times can change.'))
			.toBeVisible();
		await expect.element(screen.getByLabelText('Bet statement')).toBeEnabled();
		await expect.element(screen.getByRole('radio', { name: 'Radio buttons' })).toBeEnabled();
		await expect.element(screen.getByRole('radio', { name: 'Dropdown' })).toBeEnabled();
		await expect.element(screen.getByRole('radio', { name: 'Multiple choice' })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('radio', { name: 'Free text' })).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Option 1')).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Option 2')).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: '+ Add option' })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
	});

	it('keeps statement and presentation editable after the Bet locks, even with no Picks', async () => {
		const screen = await render(EditBetControl, { bet: { ...editableBet, status: 'LOCKED' } });
		await screen.getByRole('button', { name: 'Edit' }).click();

		await expect.element(screen.getByLabelText('Bet statement')).toBeEnabled();
		await expect.element(screen.getByRole('radio', { name: 'Dropdown' })).toBeEnabled();
		await expect.element(screen.getByRole('radio', { name: 'Multiple choice' })).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Option 1')).not.toBeInTheDocument();
		await expect.element(screen.getByText('Picks are locked. Only the statement, presentation and times can change.')).toBeVisible();
	});

	it('uses singular Pick count for 1 pick and statement-only copy for a text Bet', async () => {
		const screen = await render(EditBetControl, {
			bet: { ...editableBet, answer_type: 'text', options: [], pick_count: 1 }
		});
		await screen.getByRole('button', { name: 'Edit' }).click();

		await expect
			.element(screen.getByText('1 pick so far. Only the statement and times can change.'))
			.toBeVisible();
		await expect.element(screen.getByLabelText('Bet statement')).toBeEnabled();
		await expect.element(screen.getByRole('radio', { name: 'Free text' })).not.toBeInTheDocument();
	});

	it('hides Edit for non-Creators, closed Bets and resolved Bets (50.4, 50.5)', async () => {
		page.data.user = { id: 'u2', name: 'Ben' };
		const nonCreator = await render(EditBetControl, { bet: editableBet });
		await expect.element(nonCreator.getByRole('button', { name: 'Edit' })).not.toBeInTheDocument();

		page.data.user = creator;
		const closed = await render(EditBetControl, { bet: { ...editableBet, status: 'CLOSED' } });
		await expect.element(closed.getByRole('button', { name: 'Edit' })).not.toBeInTheDocument();

		const resolved = await render(EditBetControl, {
			bet: { ...editableBet, resolution: { type: 'choice', winning_outcome_id: 'o1' } }
		});
		await expect.element(resolved.getByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
	});

	it('confirms saved edits for this Bet only once the form closes', async () => {
		page.form = { action: 'updateBet', betId: editableBet.id, saved: true };
		const screen = await render(EditBetControl, { bet: editableBet });
		await expect.element(screen.getByRole('status')).toHaveTextContent('Changes saved.');
	});

	describe("the Bet's own times (US47)", () => {
		const timed: Bet = { ...editableBet, lock_at: '2030-06-08T18:00:00Z', deadline: '2030-06-08T20:00:00Z' };

		it('pre-fills the times and posts only the ones that changed (47.7)', async () => {
			const screen = await render(EditBetControl, { bet: timed });
			await screen.getByRole('button', { name: 'Edit' }).click();
			const lock = screen.getByLabelText('Bet pick lock (optional)');
			await expect.element(lock).toHaveValue(toLocalInput(timed.lock_at!));
			await expect.element(screen.getByLabelText('Bet deadline (optional)')).toHaveValue(toLocalInput(timed.deadline!));

			const form = (lock.element() as HTMLInputElement).form!;
			expect(new FormData(form).has('lock_at')).toBe(false);
			expect(new FormData(form).has('deadline')).toBe(false);

			await screen.getByRole('button', { name: 'Clear lock' }).click();
			await screen.getByLabelText('Bet deadline (optional)').fill('2030-06-09T09:00');
			const data = new FormData(form);
			expect(data.get('lock_at')).toBe('');
			expect(data.get('deadline')).toBe(new Date('2030-06-09T09:00').toISOString());
		});

		it('keeps the times editable once the Bet has Picks or is locked', async () => {
			const screen = await render(EditBetControl, { bet: { ...timed, status: 'LOCKED', pick_count: 2 } });
			await screen.getByRole('button', { name: 'Edit' }).click();
			await expect.element(screen.getByLabelText('Bet deadline (optional)')).toBeEnabled();
		});

		it('shows the times the API refused as field errors (47.2)', async () => {
			page.form = {
				action: 'updateBet',
				betId: timed.id,
				error: 'Please fix the errors below.',
				fields: { lock_at: "Field 'lock_at' must be no later than the bet's deadline." },
				values: { statement: 'Who wins?', options: [], presentation: 'dropdown', lock_at: '2030-06-08T22:00:00.000Z' }
			};
			const screen = await render(EditBetControl, { bet: timed });
			await screen.getByRole('button', { name: 'Edit' }).click();
			const lock = screen.getByLabelText('Bet pick lock (optional)');
			await expect.element(lock).toHaveValue(toLocalInput('2030-06-08T22:00:00.000Z'));
			await expect.element(lock).toHaveAttribute('aria-invalid', 'true');
			await expect.element(screen.getByText("Field 'lock_at' must be no later than the bet's deadline.")).toBeVisible();
		});
	});
});
