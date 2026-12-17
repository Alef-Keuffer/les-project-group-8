import { beforeEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { Bet } from '#lib/types.ts';
import BetPickingControl from './BetPickingControl.svelte';
import { finishSubmit, invalidateAll, submittedAction, submittedFormData } from './form-actions.mock.ts';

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
	effective_lock_at: '2030-06-15T12:30:00Z',
	effective_deadline: '2030-06-15T12:30:00Z',
	status: 'OPEN',
	created_at: '',
	pick_count: 0
};

describe('BetPickingControl', () => {
	beforeEach(() => {
		page.data = { user: creator, pool: { creator, status: 'OPEN' } };
		page.form = null;
		invalidateAll.mockClear();
		submittedAction.mockClear();
		submittedFormData.mockClear();
	});

	it('locks only this Bet through the confirm step, which Cancel leaves (47.6)', async () => {
		const screen = await render(BetPickingControl, { bet });
		const lock = screen.getByRole('button', { name: 'Lock picks now' });
		await lock.click();
		await expect.element(lock).toHaveAttribute('aria-expanded', 'true');
		const confirm = screen.getByRole('form', { name: 'Lock picks on this bet now?' });
		await confirm.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(confirm).not.toBeInTheDocument();
		await expect.element(lock).toHaveFocus();

		await lock.click();
		await confirm.getByRole('button', { name: 'Confirm lock' }).click();
		await expect.element(confirm.getByRole('button', { name: 'Confirm lock' })).toBeDisabled();
		expect(submittedAction).toHaveBeenCalledExactlyOnceWith('?/lockBet');
		expect((submittedFormData.mock.calls[0][0] as FormData).get('bet_id')).toBe('b1');
		await finishSubmit('success');
		await expect.element(confirm).not.toBeInTheDocument();
	});

	it('leaves the confirm step on Escape and returns focus to its button', async () => {
		const screen = await render(BetPickingControl, { bet });
		const close = screen.getByRole('button', { name: 'Close picking now' });
		await close.click();
		await expect.element(screen.getByRole('form', { name: 'Close picking on this bet now?' })).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await expect.element(screen.getByRole('form', { name: 'Close picking on this bet now?' })).not.toBeInTheDocument();
		await expect.element(close).toHaveFocus();
	});

	it('closes only this Bet through the confirm step (47.6)', async () => {
		const screen = await render(BetPickingControl, { bet });
		await screen.getByRole('button', { name: 'Close picking now' }).click();
		const confirm = screen.getByRole('form', { name: 'Close picking on this bet now?' });
		await expect.element(confirm.getByText('A closed bet never reopens', { exact: false })).toBeVisible();
		await confirm.getByRole('button', { name: 'Confirm close' }).click();
		expect(submittedAction).toHaveBeenCalledExactlyOnceWith('?/closeBet');
		expect((submittedFormData.mock.calls[0][0] as FormData).get('bet_id')).toBe('b1');
	});

	it('offers only Close picking now on a locked Bet', async () => {
		const screen = await render(BetPickingControl, { bet: { ...bet, status: 'LOCKED' } });
		await expect.element(screen.getByRole('button', { name: 'Lock picks now' })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Close picking now' })).toBeVisible();
	});

	it.each([
		['a closed Bet', { status: 'CLOSED' }],
		['a resolved Bet', { status: 'CLOSED', resolution: { type: 'choice', winning_outcome_id: 'o1' } }]
	] as const)('offers neither button on %s', async (_, change) => {
		const screen = await render(BetPickingControl, { bet: { ...bet, ...change } });
		await expect.element(screen.getByRole('button', { name: 'Close picking now' })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Lock picks now' })).not.toBeInTheDocument();
	});

	it('hides both buttons from other Users', async () => {
		page.data.user = { id: 'u2', name: 'Ben' };
		const screen = await render(BetPickingControl, { bet });
		await expect.element(screen.getByRole('button', { name: 'Close picking now' })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Lock picks now' })).not.toBeInTheDocument();
	});

	it('shows a refusal for this Bet and reloads the Pool', async () => {
		const screen = await render(BetPickingControl, { bet });
		await screen.getByRole('button', { name: 'Lock picks now' }).click();
		await screen.getByRole('button', { name: 'Confirm lock' }).click();
		await finishSubmit('failure');
		expect(invalidateAll).toHaveBeenCalledOnce();
	});

	it('shows a refusal only on the Bet it was for', async () => {
		page.form = { action: 'lockBet', betId: 'b1', error: 'Picks are already locked for this bet.' };
		const screen = await render(BetPickingControl, { bet });
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Picks are already locked for this bet.');
	});

	it('ignores a refusal for another Bet', async () => {
		page.form = { action: 'closeBet', betId: 'b2', error: 'This bet is closed, and a closed bet never reopens.' };
		const screen = await render(BetPickingControl, { bet });
		await expect.element(screen.getByRole('alert')).not.toBeInTheDocument();
	});
});
