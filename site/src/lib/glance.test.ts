import { describe, expect, it } from 'vitest';
import { claimPage } from './claim.ts';
import { glance, type Facts } from './glance.ts';
import { LINES } from './lines.ts';

const at = { repo: 'o/r', target: 'iter-4', path: 'docs/iterations/4/CLAIM.md' };
const line = (key: string) => LINES.find((l) => l.key === key)!;
const section = (body: string) => claimPage(`## Line\n\n${body}`, '', at)[1];
const ac = (tested: boolean, live = true) => ({
	id: 'x',
	superseded: !live,
	live,
	manual: null,
	tests: tested ? [{ suite: 'backend', name: 't', result: 'passed', file: 'f' }] : []
});
const story = (status: string, acs: ReturnType<typeof ac>[]) => ({
	id: 'US1',
	title: 't',
	status,
	stretch: false,
	frontmatter: {},
	acs
});
const facts: Facts = {
	report: {
		progress: {
			available: true,
			overall: { done: 3, total: 4, unknown: 0 },
			outcomes: { O1: { done: 1, total: 1 }, O2: { done: 2, total: 3 } }
		},
		stories: [story('Done', [ac(true), ac(false), ac(true, false)]), story('Later', [ac(false)])]
	},
	aiLog: ['2026-12-05-1300Z-a.md', '2026-12-05-1500Z-b.md', '2026-12-07-0900Z-c.md']
};

describe('glance', () => {
	it('shows User Stories as stories Done of those in scope, on a meter', () => {
		expect(glance(line('stories'), section('x'), facts)).toEqual({
			sentence: '3 of 4 stories in the MVP are Done.',
			figure: '3/4',
			label: 'stories Done',
			visual: { kind: 'meter', ratio: 0.75 }
		});
	});

	it("shows Acceptance Tests as the Done stories' live criteria that have a test", () => {
		expect(glance(line('acceptance'), section('x'), facts)).toEqual({
			sentence: '1 of 2 acceptance criteria of Done stories have an automated test.',
			figure: '50%',
			label: 'criteria automated',
			visual: { kind: 'meter', ratio: 0.5 }
		});
	});

	it('shows Product Vision as the MVP outcomes', () => {
		expect(glance(line('vision'), section('x'), facts)).toMatchObject({
			figure: '2',
			label: 'MVP outcomes',
			visual: { kind: 'chips', items: ['O1', 'O2'] }
		});
	});

	it('shows AI critique as the sessions logged, per day from the first to the last', () => {
		expect(glance(line('ai'), section('x'), facts)).toEqual({
			sentence: '3 AI sessions logged in this iteration.',
			figure: '3',
			label: 'sessions logged',
			visual: { kind: 'bars', values: [2, 0, 1] }
		});
	});

	it("falls back to the claim section's first sentence and its links", () => {
		const unit = section(
			'Open [the policy](https://x.test/p) and [run 7](https://x.test/r). More.'
		);
		expect(glance(line('unit'), unit, facts)).toEqual({
			sentence: 'Open the policy and run 7.',
			figure: '2',
			label: 'links in the claim',
			visual: { kind: 'chips', items: ['the policy', 'run 7'] }
		});
		expect(glance(line('stories'), unit, { report: null, aiLog: [] }).label).toBe(
			'links in the claim'
		);
	});

	it('reads links and sentences as plain text, code marks and tags gone', () => {
		const ci = section(
			'Open [`docs/pipeline.md`](https://x.test/p) (and [`render.yaml`](https://x.test/r)).'
		);
		expect(glance(line('ci'), ci, facts)).toMatchObject({
			sentence: 'Open docs/pipeline.md (and render.yaml).',
			visual: { kind: 'chips', items: ['docs/pipeline.md', 'render.yaml'] }
		});
	});

	it('states a missing claim section as a gap', () => {
		expect(glance(line('unit'), null, facts)).toEqual({
			sentence: 'The claim has no "Unit Tests" section.',
			figure: '0',
			label: 'links in the claim',
			visual: { kind: 'gap' }
		});
	});
});
