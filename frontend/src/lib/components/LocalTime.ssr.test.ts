import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import LocalTime from './LocalTime.svelte';

describe('LocalTime (SSR)', () => {
	it('renders an empty <time> on the server so hydration never mismatches or flashes UTC', () => {
		const iso = '2026-12-01T18:05:00Z';
		const { body } = render(LocalTime, { props: { iso } });
		expect(body).toContain(`<time datetime="${iso}">`);
		const inner = body.replace(/<[^>]+>/g, '');
		expect(inner).toBe('');
	});
});
