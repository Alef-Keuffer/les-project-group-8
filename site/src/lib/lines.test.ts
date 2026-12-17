import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { claimPage } from './claim.ts';
import { LINES, ledger, lookFor } from './lines.ts';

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

describe('the claim template (docs/templates/claim.md)', () => {
	const template = readFileSync(
		new URL('../../../docs/templates/claim.md', import.meta.url),
		'utf8'
	).split('\n---\n')[1];
	const sections = claimPage(template, '', { ...at, path: 'docs/iterations/N/CLAIM.md' });

	it('opens with "Start here", linking the site for the tag', () => {
		expect(sections[0].html).toMatch(
			/^<h1[^>]*>CLAIM — Iteration N<\/h1>\n<p><strong>Start here:<\/strong> <a href="https:\/\/mesw-les-2627\.github\.io\/les-project-group-8\/iter-N\/">/
		);
	});

	it('still links what the rules require: tag, compare, Release, its Pages copy and the badge', () => {
		const hrefs = sections[0].links.map((l) => l.href);
		for (const required of [
			'https://github.com/MESW-LES-2627/les-project-group-8/tree/iter-N',
			'https://github.com/MESW-LES-2627/les-project-group-8/compare/iter-(N-1)...iter-N',
			'https://github.com/MESW-LES-2627/les-project-group-8/releases/tag/iter-N',
			'https://mesw-les-2627.github.io/les-project-group-8/iter-N/'
		])
			expect(hrefs).toContain(required);
		expect(sections[0].html).toContain(
			'src="https://mesw-les-2627.github.io/les-project-group-8/iter-N/badge.svg"'
		);
	});

	it('has one section per line, so every line of the home page finds its evidence', () => {
		const { rows, unmatched } = ledger(sections);
		expect(rows.map((r) => r.section?.title)).toEqual(
			LINES.filter((l) => l.n !== null).map((l) => l.claimHeading)
		);
		expect(unmatched).toEqual([]);
	});
});

describe('lookFor', () => {
	const sheet = [
		'## The ten lines',
		'### 1. Product Vision (living)',
		'- 0: No Vision linked.',
		'Look for: the board fields, each filled in.\nAn MVP of three to five outcomes.',
		'### 2. User Stories (living)',
		'Look for: each story has an assignee.',
		'### Product Delivery (Finale only)',
		'The sheet has no rubric for this line.'
	].join('\n\n');

	it("gives each numbered line its paragraph's checks, without the label, on one line", () => {
		expect(lookFor(sheet)).toEqual(
			new Map([
				[1, 'the board fields, each filled in. An MVP of three to five outcomes.'],
				[2, 'each story has an assignee.']
			])
		);
	});

	it('finds a "Look for" for every numbered line of docs/evaluation.md', () => {
		const found = lookFor(
			readFileSync(new URL('../../../docs/evaluation.md', import.meta.url), 'utf8')
		);
		expect([...found.keys()]).toEqual(LINES.flatMap((l) => (l.n === null ? [] : [l.n])));
	});
});
