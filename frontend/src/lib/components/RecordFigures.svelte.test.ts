import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import RecordFigures from './RecordFigures.svelte';

const record = {
	user: { id: 'u1', name: 'Ana' },
	pools: [{ id: 'p1', name: 'A' }],
	wins: 3,
	losses: 3,
	pools_resolved: 3,
	pools_won: 2
};

describe('RecordFigures', () => {
	it('shows Pool wins out of resolved Pools, Accuracy as a whole percentage, wins and losses (34.8, 34.10)', async () => {
		const screen = await render(RecordFigures, { record });
		await expect.element(screen.getByRole('definition').nth(0)).toHaveTextContent('2 of 3');
		await expect.element(screen.getByRole('definition').nth(1)).toHaveTextContent('50%');
		await expect.element(screen.getByRole('definition').nth(2)).toHaveTextContent('3');
		await expect.element(screen.getByRole('definition').nth(3)).toHaveTextContent('3');
	});

	it('shows no Accuracy, not 0%, without wins or losses (34.9)', async () => {
		const screen = await render(RecordFigures, { record: { ...record, wins: 0, losses: 0 } });
		await expect.element(screen.getByRole('definition').nth(1)).toHaveTextContent('—');
	});
});
