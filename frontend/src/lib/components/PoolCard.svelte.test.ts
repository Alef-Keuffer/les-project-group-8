import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { PoolSummary } from '#lib/types.ts';
import PoolCard from './PoolCard.svelte';

const pool: PoolSummary = {
	id: 'p1',
	name: 'Derby',
	description: 'Weekend games',
	deadline: '2030-01-01T12:00:00Z',
	status: 'OPEN',
	creator: { id: 'u1', name: 'Ana' },
	listed: true,
	membership: 'none',
	bet_count: 1
};

describe('PoolCard', () => {
	it('shows an open Pool with its description and one bet', async () => {
		const screen = await render(PoolCard, { pool });
		await expect.element(screen.getByText('Weekend games')).toBeVisible();
		await expect.element(screen.getByText('1 bet', { exact: true })).toBeVisible();
		await expect.element(screen.getByText('Open', { exact: true })).toBeVisible();
		await expect.element(screen.getByRole('article')).not.toHaveClass('border-dashed');
	});

	it('shows a closed Pool with no description and several bets', async () => {
		const screen = await render(PoolCard, {
			pool: { ...pool, description: '', status: 'CLOSED', bet_count: 2 }
		});
		await expect.element(screen.getByText('Weekend games')).not.toBeInTheDocument();
		await expect.element(screen.getByText('2 bets')).toBeVisible();
		await expect.element(screen.getByText('Closed', { exact: true })).toBeVisible();
		await expect.element(screen.getByText('Needs resolution')).not.toBeInTheDocument();
	});

	it('visually distinguishes a Locked Pool that still has time before its deadline', async () => {
		const screen = await render(PoolCard, { pool: { ...pool, status: 'LOCKED' } });
		await expect.element(screen.getByText('Locked', { exact: true })).toBeVisible();
		await expect.element(screen.getByRole('article')).toHaveClass('border-dashed');
	});

	it('shows Needs resolution when awaiting_resolution_count is above zero (54.2)', async () => {
		const screen = await render(PoolCard, {
			pool: { ...pool, status: 'CLOSED', bet_count: 2, awaiting_resolution_count: 2 }
		});
		await expect.element(screen.getByText('Needs resolution', { exact: true })).toBeVisible();
	});

	it('includes Needs resolution on a featured Pool card when awaiting_resolution_count is above zero (54.2)', async () => {
		const screen = await render(PoolCard, {
			pool: { ...pool, status: 'CLOSED', bet_count: 2, awaiting_resolution_count: 1 },
			featured: true
		});
		await expect.element(screen.getByText('Needs resolution', { exact: true })).toBeInTheDocument();
	});

	it('hides Needs resolution when awaiting_resolution_count is zero or omitted (54.2)', async () => {
		const screen = await render(PoolCard, {
			pool: { ...pool, status: 'CLOSED', bet_count: 2, awaiting_resolution_count: 0 }
		});
		await expect.element(screen.getByText('Needs resolution')).not.toBeInTheDocument();
	});

	it('shows the Resolved badge for a RESOLVED Pool (54.3)', async () => {
		const screen = await render(PoolCard, {
			pool: { ...pool, status: 'RESOLVED', bet_count: 2, awaiting_resolution_count: 0 }
		});
		await expect.element(screen.getByText('Resolved', { exact: true })).toHaveClass('text-[var(--resolved)]');
		await expect.element(screen.getByRole('article')).toHaveClass('border-dashed');
		await expect.element(screen.getByRole('link', { name: 'View pool' })).toBeVisible();
		await expect.element(screen.getByText('Needs resolution')).not.toBeInTheDocument();
	});
});
