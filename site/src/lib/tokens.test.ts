import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The site's colours are the product's tokens (frontend/src/tokens.css), never a copy that can drift (#638).
const src = new URL('../', import.meta.url);
const styled = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((file) =>
	/\.(svelte|css)$/.test(file)
);

describe('site styles take their colours from the product tokens', () => {
	it.each(styled)('%s has no colour of its own', (file) => {
		const source = readFileSync(new URL(file, src), 'utf8');
		expect(source.match(/#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?)\(/g) ?? []).toEqual([]);
	});

	it('the layout loads the frontend token file', () => {
		const layout = readFileSync(new URL('routes/+layout.svelte', src), 'utf8');
		expect(layout).toContain("frontend/src/tokens.css'");
	});
});
