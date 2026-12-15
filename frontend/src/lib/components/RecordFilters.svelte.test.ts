import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import RecordFilters from './RecordFilters.svelte';

describe('RecordFilters', () => {
	it('links each filter to the Record it shows, marking the current one (34.6)', async () => {
		const screen = await render(RecordFilters, { userId: 'u1', filter: 'listed' });
		await expect.element(screen.getByRole('link', { name: 'All' })).toHaveAttribute('href', '/record/u1');
		await expect.element(screen.getByRole('link', { name: 'Listed' })).toHaveAttribute('aria-current', 'true');
		await expect.element(screen.getByRole('link', { name: 'Played together' })).toHaveAttribute(
			'href',
			'/record/u1?show=together'
		);
	});
});
