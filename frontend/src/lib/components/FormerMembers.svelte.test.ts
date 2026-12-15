import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import FormerMembers from './FormerMembers.svelte';

vi.mock('$app/forms', () => import('./form-actions.mock.ts'));

const formerMembers = [{ user: { id: 'u2', name: 'Bruno' }, picks: 2 }];

describe('FormerMembers', () => {
	it('lists former Members with their Picks and confirms before deleting them (38.5)', async () => {
		const screen = await render(FormerMembers, { formerMembers });
		await expect.element(screen.getByRole('link', { name: 'Bruno' })).toHaveAttribute('href', '/record/u2'); // 34.11
		await expect.element(screen.getByText('2 picks')).toBeVisible();
		await screen.getByRole('button', { name: "Delete Bruno's picks" }).click();
		await expect.element(screen.getByText("Delete 2 picks? This can't be undone.")).toBeVisible();
		await expect.element(screen.getByRole('button', { name: 'Yes, delete' })).toBeEnabled();
	});

	it('says so when there are none', async () => {
		const screen = await render(FormerMembers, { formerMembers: [] });
		await expect.element(screen.getByText('No former members have picks here.')).toBeVisible();
	});

	it('shows the error of a failed deletion', async () => {
		const form = { action: 'deletePicks', error: 'Former member not found.' };
		const screen = await render(FormerMembers, { formerMembers, form });
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Former member not found.');
	});
});
