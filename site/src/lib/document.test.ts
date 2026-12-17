import { describe, expect, it } from 'vitest';
import { claimDocuments, documentRoute, renderDocument } from './document.ts';

const repo = 'MESW-LES-2627/les-project-group-8';
const at = { repo, target: 'iter-4', path: 'docs/iterations/4/i04.d004-testing.md' };

describe('renderDocument', () => {
	it('takes the title, the summary and each later section apart', () => {
		const doc = renderDocument(
			'# Testing policy\n\n## Summary\n\nWe test **at seams**.\n\n## Coverage\n\nAll of it.\n\n### Backend\n\nMost.\n\n## Coverage\n\nAgain.\n',
			at
		);
		expect(doc.title).toBe('Testing policy');
		expect(doc.summary).toContain('<strong>at seams</strong>');
		expect(doc.sections.map((s) => [s.title, s.id])).toEqual([
			['Coverage', 'coverage'],
			['Coverage', 'coverage-1']
		]);
		expect(doc.sections[0].html).toContain('<h3 id="backend">Backend</h3>');
		expect(doc.sections[0].html).not.toContain('Again');
	});

	it('has no summary when the first section is not `## Summary`, and keeps the text before it', () => {
		const doc = renderDocument('# Old doc\n\nIntro text.\n\n## Scope\n\nX.\n', at);
		expect(doc.summary).toBeNull();
		expect(doc.intro).toContain('Intro text.');
		expect(doc.sections.map((s) => s.title)).toEqual(['Scope']);
	});

	it('leaves out a YAML frontmatter block', () => {
		const doc = renderDocument('---\nstatus: accepted\n---\n\n# ADR\n\n## Context\n\nX.\n', at);
		expect(doc.title).toBe('ADR');
		expect(doc.sections.map((s) => s.title)).toEqual(['Context']);
		expect(doc.intro).not.toContain('status');
	});

	it('falls back to the file name when there is no `#` title', () => {
		expect(renderDocument('## Summary\n\nS.\n', at).title).toBe('i04.d004-testing.md');
	});

	it('rewrites relative links to permalinks at the target and leaves anchors alone', () => {
		const doc = renderDocument(
			'# T\n\n## Summary\n\nSee [mvp](../../mvp.md#scope), [below](#coverage) and ![b](b.png).\n',
			at
		);
		expect(doc.summary).toContain(
			`href="https://github.com/${repo}/blob/iter-4/docs/mvp.md#scope"`
		);
		expect(doc.summary).toContain('href="#coverage"');
		expect(doc.summary).toContain(
			`src="https://github.com/${repo}/raw/iter-4/docs/iterations/4/b.png"`
		);
	});

	it('highlights fenced code by its language', () => {
		const doc = renderDocument(
			'# T\n\n## Code\n\n```ts\nconst a = 1;\n```\n\n```\nplain <b>\n```\n',
			at
		);
		expect(doc.sections[0].html).toContain('<span class="hljs-keyword">const</span>');
		expect(doc.sections[0].html).toContain('plain &lt;b&gt;');
	});
});

describe('house components', () => {
	const section = (md: string, site?: Parameters<typeof renderDocument>[2]) =>
		renderDocument(`# T\n\n## S\n\n${md}\n`, at, site).sections[0].html;

	it('renders a GitHub admonition as a titled box of its kind', () => {
		const html = section('> [!WARNING]\n> Frozen: **kept** as it was.');
		expect(html).toContain('<aside class="admonition warning">');
		expect(html).toContain('<p class="admonition-title">Warning</p>');
		expect(html).toContain('Frozen: <strong>kept</strong> as it was.');
		expect(html).not.toContain('[!WARNING]');
		expect(section('> Just a quote.')).toContain('<blockquote>');
	});

	// The page of at.path is docs/docs/iterations/4/i04.d004-testing/: five levels below the site root.
	const up = '../../../../../';
	const site = {
		pages: new Set(['docs/stories/US12.md', 'docs/iterations/3/i03.d009-retrospective.md']),
		files: new Set([
			'docs/stories/US12.md',
			'docs/stories/US13.md',
			'docs/iterations/3/i03.d009-retrospective.md',
			'docs/adr/0003-flask-is-the-only-door-to-app-tables.md',
			'backend/app/routes.py'
		])
	};

	it('links a story id to its page in the site, else to its file at the tag, else to nothing', () => {
		const html = section('US12 and US13, then US99.', site);
		expect(html).toContain(`<a class="chip" href="${up}docs/docs/stories/US12/">US12</a>`);
		expect(html).toContain(
			`<a class="chip" href="https://github.com/${repo}/blob/iter-4/docs/stories/US13.md">US13</a>`
		);
		expect(html).toContain('<span class="chip">US99</span>');
	});

	it('links issue and PR numbers to GitHub, where an issue number redirects to its PR', () => {
		expect(section('Fixed in #179.', site)).toContain(
			`<a class="chip" href="https://github.com/${repo}/issues/179">#179</a>`
		);
	});

	it('links a retrospective item to its "Do differently" section', () => {
		expect(section('Follows I3-DD2.', site)).toContain(
			`<a class="chip" href="${up}docs/docs/iterations/3/i03.d009-retrospective/#do-differently">I3-DD2</a>`
		);
	});

	it('links an ADR reference to its record', () => {
		expect(section('As ADR 0003 says, and ADR-3.', site)).toContain(
			`<a class="chip" href="https://github.com/${repo}/blob/iter-4/docs/adr/0003-flask-is-the-only-door-to-app-tables.md">ADR 0003</a>`
		);
		expect(section('ADR-3.', site)).toContain('docs/adr/0003-');
	});

	it('links a repo path in code to the file, and leaves other code alone', () => {
		const html = section('See `backend/app/routes.py` and `npm test`.', site);
		expect(html).toContain(
			`<a class="chip" href="https://github.com/${repo}/blob/iter-4/backend/app/routes.py"><code>backend/app/routes.py</code></a>`
		);
		expect(html).toContain('<code>npm test</code>');
	});

	it('collapses a list of more than three test ids, in a table cell or a paragraph, to its count', () => {
		const ids = '`test_a.py::test_one`, `::test_two`, `::test_three` and `::test_four`';
		const cell = section(`| AC | Tests |\n| - | - |\n| 1.1 | ${ids} |\n| 1.2 | \`test_b.py\` |`);
		expect(cell).toContain(
			'<td><details class="tests"><summary>4 tests</summary><code>test_a.py::test_one</code>, '
		);
		expect(cell).toContain('<td><code>test_b.py</code></td>');
		expect(section(ids)).toMatch(/^<details class="tests"><summary>4 tests<\/summary>/);
		expect(section('`a`, `b`, `c`, `d`')).not.toContain('details');
		expect(section(`Run ${ids}.`)).not.toContain('details');
	});

	const raw = `https://github.com/${repo}/raw/iter-4/docs/diagrams`;

	it('shows a diagram image as a button that zooms it', () => {
		expect(section('![Layers](../../diagrams/c.svg)')).toContain(
			`<button type="button" class="zoom" aria-label="Zoom: Layers"><img src="${raw}/c.svg" alt="Layers"></button>`
		);
		expect(section('![Board](../../assets/b.png)')).not.toContain('zoom');
	});

	it('shows a diagram a paragraph links to below it, zoomable, and keeps the link', () => {
		const html = section('The [component diagram](../../diagrams/c.svg) shows it.');
		expect(html).toContain(`<a href="https://github.com/${repo}/blob/iter-4/docs/diagrams/c.svg">`);
		expect(html).toContain(
			`</p>\n<figure class="diagram"><button type="button" class="zoom" aria-label="Zoom: component diagram"><img src="${raw}/c.svg" alt="component diagram"></button></figure>`
		);
		expect(section('![C](../../diagrams/c.svg) [SVG](../../diagrams/c.svg)')).not.toContain(
			'figure'
		);
	});

	it('leaves references alone inside links, code and words', () => {
		const html = section('[US12 #179](https://x.y/) `US12` FOCUS12 a#179 &#35;', site);
		expect(html).not.toContain('chip');
	});
});

describe('claimDocuments', () => {
	const claimAt = { repo, target: 'iter-4', path: 'docs/iterations/4/CLAIM.md' };

	it('lists each Markdown file of this repo the claim links, once, relative or absolute at any ref', () => {
		const claim = [
			'[vision](i04.d001-vision.md) [again](i04.d001-vision.md#goals)',
			`[pipeline](https://github.com/${repo}/blob/iter-4/docs/pipeline.md#ruleset)`,
			`[old retro](https://github.com/${repo}/blob/iter-3/docs/iterations/3/i03.d009-retrospective.md)`,
			`[api](https://github.com/${repo}/blob/iter-4/docs/openapi.yaml) [img](../../assets/a.png)`,
			'[other repo](https://github.com/x/y/blob/main/README.md) [site](https://example.com/a.md)'
		].join('\n');
		expect(claimDocuments(claim, claimAt)).toEqual([
			'docs/iterations/4/i04.d001-vision.md',
			'docs/pipeline.md',
			'docs/iterations/3/i03.d009-retrospective.md'
		]);
	});
});

describe('documentRoute', () => {
	it('is the repo path under docs/, without the .md', () => {
		expect(documentRoute('docs/iterations/4/i04.d004-testing.md')).toBe(
			'docs/docs/iterations/4/i04.d004-testing/'
		);
	});
});
