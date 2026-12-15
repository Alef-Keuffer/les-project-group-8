import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PoolChooser from './PoolChooser.svelte';

const pools = [
	{ id: 'a', name: 'Pool A', listed: true, viewer_played: false },
	{ id: 'b', name: 'Pool B', listed: true, viewer_played: true }
];

describe('PoolChooser', () => {
	it('offers each Pool, with the selected ones checked', async () => {
		const screen = await render(PoolChooser, { pools, selected: ['b'], filter: 'all' });
		await screen.getByText('Choose Pools').click();
		await expect.element(screen.getByRole('checkbox', { name: 'Pool A' })).not.toBeChecked();
		await expect.element(screen.getByRole('checkbox', { name: 'Pool B' })).toBeChecked();
	});

	it('cannot show a Record of no Pools (34.12)', async () => {
		const screen = await render(PoolChooser, { pools, selected: ['b'], filter: 'all' });
		await screen.getByText('Choose Pools').click();
		await screen.getByRole('checkbox', { name: 'Pool B' }).click();
		await expect.element(screen.getByRole('button', { name: 'Show record' })).toBeDisabled();
		await expect.element(screen.getByText('Choose at least one Pool.')).toBeVisible();
	});
});
