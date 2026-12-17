import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { claimPage } from './claim.ts';
import { LINES, ledger } from './lines.ts';

const at = { repo: 'o/r', target: 'iter-4', path: 'docs/iterations/4/CLAIM.md' };
const claim = (...headings: string[]) =>
	claimPage(
		['# CLAIM', ...headings.map((h) => `## ${h}\n\nSee [${h}](https://x.test/${h.length}).`)].join(
			'\n\n'
		),
		'',
		at
	);

describe('LINES', () => {
	it('is the grading sheet in sheet order, as docs/evaluation.md lists it', () => {
		const sheet = [
			...readFileSync(new URL('../../../docs/evaluation.md', import.meta.url), 'utf8').matchAll(
				/^### (?:\d+\. )?(.+?)(?: \((?:living|bound|Finale only)\))?$/gm
			)
		].map(([, title]) => title);
		expect(LINES.map((l) => l.title)).toEqual(sheet);
	});
});

describe('ledger', () => {
	it('matches each line to its claim section by heading, in any case, in sheet order', () => {
		const { rows, unmatched } = ledger(
			claim('ai critique', 'Product Vision', 'Repository health', 'Staging/Production server')
		);
		expect(rows.map((r) => r.line.title)).toEqual(LINES.slice(0, 10).map((l) => l.title));
		expect(rows[0].section?.links).toEqual([{ text: 'Product Vision', href: 'https://x.test/14' }]);
		expect(rows[8].section?.title).toBe('Repository health');
		expect(rows[9].section?.title).toBe('ai critique');
		expect(unmatched).toEqual([]);
	});

	it('keeps a line with no claim section, with no section, so the page can show the gap', () => {
		const { rows } = ledger(claim('Product Vision'));
		expect(rows).toHaveLength(10);
		expect(rows[1]).toMatchObject({ line: { title: 'User Stories' }, section: null });
	});

	it('returns a claim section with no line, never drops it', () => {
		const { unmatched } = ledger(claim('Product Vision', 'Team charter'));
		expect(unmatched.map((s) => s.title)).toEqual(['Team charter']);
	});

	it('adds Product Delivery only when the claim is the Finale, which has that section', () => {
		expect(ledger(claim('Product Vision')).rows.map((r) => r.line.title)).not.toContain(
			'Product Delivery'
		);
		const finale = ledger(claim('Product Vision', 'Product Delivery')).rows;
		expect(finale).toHaveLength(11);
		expect(finale[10].section?.title).toBe('Product Delivery');
	});
});
