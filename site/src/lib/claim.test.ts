import { describe, expect, it } from 'vitest';
import { blobPath, claimPage, claimPath, siteRoot, versions } from './claim.ts';

const repo = 'MESW-LES-2627/les-project-group-8';
const at = { repo, target: 'iter-4', path: 'docs/iterations/4/CLAIM.md' };

describe('claimSections', () => {
	it('rewrites relative repo links to permalinks at the target', () => {
		const [intro] = claimPage(
			'See [pipeline](../../pipeline.md#ruleset), [log](ai-log/) and ![board](../../assets/b.png).',
			'',
			at
		);
		expect(intro.html).toContain(
			'href="https://github.com/MESW-LES-2627/les-project-group-8/blob/iter-4/docs/pipeline.md#ruleset"'
		);
		expect(intro.html).toContain(
			'href="https://github.com/MESW-LES-2627/les-project-group-8/blob/iter-4/docs/iterations/4/ai-log/"'
		);
		expect(intro.html).toContain(
			'src="https://github.com/MESW-LES-2627/les-project-group-8/raw/iter-4/docs/assets/b.png"'
		);
	});
});

describe('claimPage', () => {
	it('leaves absolute links and anchors alone', () => {
		const [intro] = claimPage(
			'[a](https://example.com/x) [b](#user-stories) [c](mailto:a@b.c)',
			'',
			at
		);
		expect(intro.html).toContain('href="https://example.com/x"');
		expect(intro.html).toContain('href="#user-stories"');
		expect(intro.html).toContain('href="mailto:a@b.c"');
	});

	it('splits the claim at its sections and expands each into its generated views', () => {
		const claim =
			'# CLAIM\n\nIntro.\n\n## User Stories\n\nOpen the stories.\n\n## Unit Tests\n\nCoverage.';
		const views =
			'Generated from `iter-4`.\n\n## MVP progress\n\n3 of 9 stories\n\n## Story index\n\n| Story |\n| --- |\n| US1 |\n\n## Epic map\n\nE1';
		const sections = claimPage(claim, views, at);
		expect(sections.map((s) => [s.title, s.id])).toEqual([
			[null, null],
			['User Stories', 'user-stories'],
			['Unit Tests', 'unit-tests']
		]);
		expect(sections[0].html).toContain('<h1 id="claim">CLAIM</h1>');
		expect(sections[1].html).toContain('Open the stories.');
		expect(sections[1].views.map((v) => v.title)).toEqual(['Story index', 'Epic map']);
		expect(sections[1].views[0].html).toContain('<td>US1</td>');
		expect(sections[2].views).toEqual([]);
	});

	it("lists each section's own links, as permalinks", () => {
		const claim =
			'# CLAIM\n\n[tag](https://x.test/tag)\n\n## Unit Tests\n\nOpen [the policy](../../testing.md#policy) and [run 7][run].\n\n[run]: https://x.test/runs/7';
		const [intro, unit] = claimPage(claim, '', at);
		expect(intro.links).toEqual([{ text: 'tag', href: 'https://x.test/tag' }]);
		expect(unit.links).toEqual([
			{
				text: 'the policy',
				href: 'https://github.com/MESW-LES-2627/les-project-group-8/blob/iter-4/docs/testing.md#policy'
			},
			{ text: 'run 7', href: 'https://x.test/runs/7' }
		]);
	});

	it('expands the Product Increment into the generated one, or the MVP progress without it', () => {
		const claim = '# CLAIM\n\n## Product Increment\n\nAccept.';
		const increment = claimPage(
			claim,
			'## Product Increment\n\n2 of 3\n\n## Story index\n\nUS1',
			at
		);
		expect(increment[1].views.map((v) => v.title)).toEqual(['Product Increment']);
		const progress = claimPage(claim, '## MVP progress\n\n2 of 3', at);
		expect(progress[1].views.map((v) => v.title)).toEqual(['MVP progress']);
	});
});

describe('claimPath', () => {
	const claims = [
		'docs/iterations/3/CLAIM.md',
		'docs/iterations/10/CLAIM.md',
		'docs/iterations/4/CLAIM.md'
	];

	it("shows a tag's own iteration claim", () => {
		expect(claimPath(claims, 'iter-4')).toBe('docs/iterations/4/CLAIM.md');
		expect(claimPath(claims, 'iter-99')).toBeUndefined();
	});

	it('shows the latest claim on staging', () => {
		expect(claimPath(claims, 'staging')).toBe('docs/iterations/10/CLAIM.md');
	});
});

describe('versions', () => {
	it('lists staging and the tags from iter-4 on, newest first', () => {
		expect(versions(['iter-3', 'iter-10', 'staging', 'iter-4', 'iter-0'])).toEqual([
			{ dir: 'staging', label: 'Staging' },
			{ dir: 'iter-10', label: 'Iteration 10' },
			{ dir: 'iter-4', label: 'Iteration 4' }
		]);
	});
});

describe('siteRoot', () => {
	it('is the directory above this version, whatever page links to it', () => {
		expect(siteRoot('/les-project-group-8/iter-4')).toBe('/les-project-group-8');
		expect(siteRoot('')).toBe('');
	});
});

describe('blobPath', () => {
	it('reads the repo path of a blob permalink at any ref, without its query or anchor, decoded', () => {
		expect(
			blobPath(`https://github.com/${repo}/blob/iter-3/docs/my%20doc.md?plain=1#top`, repo)
		).toBe('docs/my doc.md');
		expect(blobPath(`https://github.com/${repo}/blob/0a1b2c/backend/openapi.yaml`, repo)).toBe(
			'backend/openapi.yaml'
		);
	});

	it('is null for another repo, a raw or tree link, or a ref with no path', () => {
		expect(blobPath('https://github.com/other/repo/blob/main/docs/a.md', repo)).toBeNull();
		expect(blobPath(`https://github.com/${repo}/tree/main/docs`, repo)).toBeNull();
		expect(blobPath(`https://github.com/${repo}/blob/main`, repo)).toBeNull();
	});
});
