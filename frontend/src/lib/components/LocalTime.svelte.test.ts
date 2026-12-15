import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { formatDeadline, formatShortDate } from '#lib/format.ts';
import LocalTime from './LocalTime.svelte';

describe('LocalTime', () => {
	const iso = '2026-12-01T18:05:00Z';

	it('renders the full local deadline inside a <time> element after mount', async () => {
		const screen = await render(LocalTime, { iso });
		const time = screen.container.querySelector('time');
		expect(time).not.toBeNull();
		expect(time?.getAttribute('datetime')).toBe(iso);
		await expect.element(screen.getByText(formatDeadline(iso), { exact: true })).toBeVisible();
	});

	it('renders the compact format when variant is "short"', async () => {
		const screen = await render(LocalTime, { iso, variant: 'short' });
		await expect.element(screen.getByText(formatShortDate(iso), { exact: true })).toBeVisible();
	});
});
