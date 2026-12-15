import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Leaderboard from './Leaderboard.svelte';

const entries = [
	{ user: { id: 'u1', name: 'Ana' }, wins: 2, losses: 0, rank: 1, former_member: false },
	{ user: { id: 'u2', name: 'Bruno' }, wins: 1, losses: 1, rank: 2, former_member: false }
];

describe('Leaderboard', () => {
	it('says so when nobody has picked', async () => {
		const screen = await render(Leaderboard, { entries: [], currentUserId: null });
		await expect.element(screen.getByText('No picks in this pool yet.')).toBeVisible();
		await expect.element(screen.getByRole('table')).not.toBeInTheDocument();
	});

	it('lists each entry and marks the current User', async () => {
		const screen = await render(Leaderboard, { entries, currentUserId: 'u2' });
		await expect.element(screen.getByRole('rowheader', { name: 'Bruno (you)' })).toBeVisible();
		await expect.element(screen.getByRole('rowheader', { name: 'Ana', exact: true })).toBeVisible();
		await expect.element(screen.getByRole('row', { name: /Bruno/ })).toHaveClass('font-bold');
		await expect.element(screen.getByRole('row', { name: /Ana/ })).not.toHaveClass('font-bold');
	});

	it('links each participant to their Record when given a href builder', async () => {
		const screen = await render(Leaderboard, {
			entries,
			currentUserId: null,
			recordHref: (userId: string) => `/record/${userId}`
		});
		await expect.element(screen.getByRole('link', { name: 'Ana' })).toHaveAttribute('href', '/record/u1');
		await expect.element(screen.getByRole('link', { name: 'Bruno' })).toHaveAttribute('href', '/record/u2');
	});

	it('tags former Members only (38.6)', async () => {
		const flagged = [{ ...entries[0], former_member: true }, entries[1]];
		const screen = await render(Leaderboard, { entries: flagged, currentUserId: null });
		await expect.element(screen.getByRole('rowheader', { name: 'Ana former member' })).toBeVisible();
		await expect.element(screen.getByRole('rowheader', { name: 'Bruno', exact: true })).toBeVisible();
	});
});
