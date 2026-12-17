import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { screenName, siteRoutes } from './routes.ts';

function build(files: string[]): string {
	const dir = mkdtempSync(join(tmpdir(), 'site-build-'));
	for (const file of files) {
		mkdirSync(join(dir, file, '..'), { recursive: true });
		writeFileSync(join(dir, file), '');
	}
	return dir;
}

describe('siteRoutes', () => {
	it('lists every prerendered page of the build, nested ones too, and nothing else', () => {
		const dir = build([
			'index.html',
			'gallery/index.html',
			'docs/adr/0017/index.html',
			'_app/immutable/start.js',
			'favicon.png'
		]);
		expect(siteRoutes(dir)).toEqual(['/', '/docs/adr/0017/', '/gallery/']);
	});

	it('skips a page that only redirects, which has nothing of its own to capture', () => {
		const dir = build(['index.html', 'old/index.html']);
		writeFileSync(
			join(dir, 'old/index.html'),
			'<head><meta http-equiv="refresh" content="0; url=../new/"></head>'
		);
		expect(siteRoutes(dir)).toEqual(['/']);
	});
});

describe('screenName', () => {
	it('names the home page and nested routes', () => {
		expect(screenName('/')).toBe('site-home');
		expect(screenName('/docs/adr/0017/')).toBe('site-docs-adr-0017');
	});
});
