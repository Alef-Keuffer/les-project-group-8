import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { Bet } from '#lib/types.ts';
import DeleteBetControl from './DeleteBetControl.svelte';
import { finishSubmit, invalidateAll } from './form-actions.mock.ts';

const page = vi.hoisted(() => ({
	data: {} as Record<string, unknown>,
	form: null as Record<string, unknown> | null
}));
vi.mock('$app/state', () => ({ page }));
vi.mock('$app/forms', () => import('./form-actions.mock.ts'));
vi.mock('$app/navigation', () => import('./form-actions.mock.ts'));

const creator = { id: 'u1', name: 'Ana' };
const bet: Bet = {
	id: 'b1',
	pool_id: 'p1',
	statement: 'Who wins?',
	answer_type: 'choice',
	presentation: 'radio',
	resolution: null,
	revealed: false,
	options: [{ id: 'o1', label: 'Porto' }, { id: 'o2', label: 'Benfica' }],
	lock_at: null,
	deadline: null,
	effective_lock_at: '',
	effective_deadline: '',
	status: 'OPEN',
	created_at: '',
	pick_count: 2
};

describe('DeleteBetControl', () => {
	beforeEach(() => {
		page.data = { user: creator, pool: { creator, status: 'OPEN' } };
		page.form = null;
		invalidateAll.mockClear();
	});

	it.each([
		['OPEN', 0, 'picks'],
		['OPEN', 1, 'pick'],
		['CLOSED', 2, 'picks']
	] as const)('shows the count to the Creator for a %s Pool with %s Picks on the Bet', async (status, pick_count, noun) => {
		page.data.pool = { creator, status };
		const screen = await render(DeleteBetControl, { bet: { ...bet, pick_count } });
		const deleteButton = screen.getByRole('button', { name: 'Delete bet' });
		await deleteButton.click();
		const confirmation = screen.getByRole('form', { name: 'Confirm bet deletion' });
		const cancel = confirmation.getByRole('button', { name: 'Cancel' });
		await expect.element(confirmation.getByText(`This will delete the bet and ${pick_count} ${noun}.`)).toBeVisible();
		await expect.element(cancel).toHaveFocus();
		await cancel.click();
		await expect.element(confirmation).not.toBeInTheDocument();
		await expect.element(deleteButton).toHaveFocus();
	});

	it('hides deletion from other Users', async () => {
		page.data.user = { id: 'u2', name: 'Ben' };
		const screen = await render(DeleteBetControl, { bet });
		await expect.element(screen.getByRole('button', { name: 'Delete bet' })).not.toBeInTheDocument();
	});

	it('hides deletion after resolution and shows the conflict for this Bet', async () => {
		page.form = { action: 'deleteBet', betId: bet.id, error: 'This bet is already resolved.' };
		const screen = await render(DeleteBetControl, {
			bet: { ...bet, resolution: { type: 'choice', winning_outcome_id: 'o1' } }
		});
		await expect.element(screen.getByRole('button', { name: 'Delete bet' })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('alert')).toHaveTextContent('This bet is already resolved.');
	});

	it('ignores a deletion failure for another Bet', async () => {
		page.form = { action: 'deleteBet', betId: 'b2', error: 'Bet not found.' };
		const screen = await render(DeleteBetControl, { bet });
		await expect.element(screen.getByRole('alert')).not.toBeInTheDocument();
	});

	it('blocks duplicate confirmation while submitting and refreshes after a conflict', async () => {
		const screen = await render(DeleteBetControl, { bet });
		await screen.getByRole('button', { name: 'Delete bet' }).click();
		await screen.getByRole('button', { name: 'Confirm deletion' }).click();
		await expect.element(screen.getByRole('button', { name: 'Deleting…' })).toBeDisabled();
		await expect.element(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
		await finishSubmit('failure');
		await expect.element(screen.getByRole('button', { name: 'Confirm deletion' })).toBeEnabled();
		expect(invalidateAll).toHaveBeenCalledOnce();
	});
});
