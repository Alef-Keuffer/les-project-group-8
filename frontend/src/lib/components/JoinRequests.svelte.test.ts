import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { JoinRequest } from '#lib/types.ts';
import JoinRequests from './JoinRequests.svelte';
import { finishSubmit, invalidateAll } from './form-actions.mock.ts';

vi.mock('$app/forms', () => import('./form-actions.mock.ts'));
vi.mock('$app/navigation', () => import('./form-actions.mock.ts'));

const requests: JoinRequest[] = [
	{ user: { id: 'u2', name: 'Bruno' }, created_at: '2026-12-05T10:00:00Z' },
	{ user: { id: 'u3', name: 'Carla' }, created_at: '2026-12-05T11:00:00Z' }
];

describe('JoinRequests', () => {
	beforeEach(() => {
		invalidateAll.mockClear();
	});

	it('lists pending requests with Approve and Reject (35.10)', async () => {
		const screen = await render(JoinRequests, { requests, poolStatus: 'OPEN' });
		await expect.element(screen.getByRole('heading', { name: 'Join requests' })).toBeVisible();
		expect(screen.getByRole('listitem').all()).toHaveLength(2);
		await expect.element(screen.getByRole('button', { name: 'Approve Bruno' })).toBeEnabled();
		await expect.element(screen.getByRole('button', { name: 'Reject Carla' })).toBeEnabled();
	});

	it('says when there is nothing to decide', async () => {
		const screen = await render(JoinRequests, { requests: [], poolStatus: 'OPEN' });
		await expect.element(screen.getByText('No pending requests.')).toBeVisible();
	});

	it('disables Approve and Approve all while picks are locked (46.6)', async () => {
		const screen = await render(JoinRequests, { requests, poolStatus: 'LOCKED' });
		await expect.element(screen.getByRole('button', { name: 'Approve Bruno' })).toBeDisabled();
		await expect.element(screen.getByRole('button', { name: 'Approve all' })).toBeDisabled();
		await expect.element(screen.getByRole('button', { name: 'Reject Bruno' })).toBeEnabled();
		await expect
			.element(screen.getByText('Picks are locked, so requests can no longer be approved.'))
			.toBeVisible();
	});

	it('keeps requests listed after the deadline, with Approve disabled (35.9)', async () => {
		const screen = await render(JoinRequests, { requests, poolStatus: 'CLOSED' });
		await expect.element(screen.getByRole('button', { name: 'Approve Bruno' })).toBeDisabled();
		await expect.element(screen.getByRole('button', { name: 'Reject Bruno' })).toBeEnabled();
		await expect
			.element(screen.getByText('The deadline has passed, so requests can no longer be approved.'))
			.toBeVisible();
	});

	it('shows the error of a failed approval', async () => {
		const form = { action: 'approve', error: 'Join request not found.' };
		const screen = await render(JoinRequests, { requests, poolStatus: 'OPEN', form });
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Join request not found.');
	});

	it.each([
		['reloads the page after a failed action', 'failure', 1],
		['keeps the page after a successful action', 'success', 0]
	] as const)('disables decision buttons while submitting and %s', async (_, type, reloads) => {
		const screen = await render(JoinRequests, { requests, poolStatus: 'OPEN' });
		await screen.getByRole('button', { name: 'Approve Bruno' }).click();
		await expect.element(screen.getByRole('button', { name: 'Approve Bruno' })).toBeDisabled();
		await expect.element(screen.getByRole('button', { name: 'Reject Carla' })).toBeDisabled();
		await finishSubmit(type);
		await expect.element(screen.getByRole('button', { name: 'Approve Bruno' })).toBeEnabled();
		expect(invalidateAll).toHaveBeenCalledTimes(reloads);
	});

	it('re-enables decision buttons if update rejects', async () => {
		const screen = await render(JoinRequests, { requests, poolStatus: 'OPEN' });
		await screen.getByRole('button', { name: 'Approve Bruno' }).click();
		await expect.element(screen.getByRole('button', { name: 'Approve Bruno' })).toBeDisabled();
		await expect(finishSubmit('failure', () => Promise.reject(new Error('network')))).rejects.toThrow('network');
		await expect.element(screen.getByRole('button', { name: 'Approve Bruno' })).toBeEnabled();
	});

	it('shows Approve all when requests are pending, and hides it when empty', async () => {
		const openWithRequests = await render(JoinRequests, { requests, poolStatus: 'OPEN' });
		await expect.element(openWithRequests.getByRole('button', { name: 'Approve all' })).toBeEnabled();

		await openWithRequests.rerender({ requests: [], poolStatus: 'OPEN' });
		await expect.element(openWithRequests.getByRole('button', { name: 'Approve all' })).not.toBeInTheDocument();
	});

	it('disables Approve all after the lock', async () => {
		const screen = await render(JoinRequests, { requests, poolStatus: 'CLOSED' });
		await expect.element(screen.getByRole('button', { name: 'Approve all' })).toBeDisabled();
	});

	it('disables decision buttons while Approve all is submitting and shows its error on failure', async () => {
		const screen = await render(JoinRequests, { requests, poolStatus: 'OPEN' });
		await screen.getByRole('button', { name: 'Approve all' }).click();
		await expect.element(screen.getByRole('button', { name: 'Approve all' })).toBeDisabled();
		await expect.element(screen.getByRole('button', { name: 'Approve Bruno' })).toBeDisabled();
		await expect.element(screen.getByRole('button', { name: 'Reject Carla' })).toBeDisabled();
		await finishSubmit('failure', () =>
			screen.rerender({
				requests,
				poolStatus: 'CLOSED',
				form: { action: 'approveAll', error: 'Join requests are closed for this pool.' }
			})
		);
		expect(invalidateAll).toHaveBeenCalledTimes(1);
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Join requests are closed for this pool.');
		await expect.element(screen.getByRole('button', { name: 'Approve all' })).toBeDisabled();
	});
});
