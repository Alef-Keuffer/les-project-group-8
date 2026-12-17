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
