import { describe, expect, it } from 'vitest';
import { coverage, testLinks, type Report } from './traceability.ts';

const repo = 'MESW-LES-2627/les-project-group-8';
const blob = `https://github.com/${repo}/blob/iter-4/`;

describe('testLinks', () => {
	const junit = { backend: { key: 'k', run_id: '987', head_sha: 'f00d', event: 'push' } };

	it('links a test with a result to its file at the target and to its suite run', () => {
		expect(
			testLinks(
				{
					suite: 'backend',
					name: 'tests.pools.test_api.TestCreate::test_x',
					result: 'passed',
					file: 'backend/tests/pools/test_api.py'
				},
				{ repo, target: 'iter-4', junit }
			)
		).toEqual({
			source: `${blob}backend/tests/pools/test_api.py`,
			run: `https://github.com/${repo}/actions/runs/987`
		});
	});

	it('links a test with no result yet to its file, with no run', () => {
		expect(
			testLinks(
				{
					suite: 'backend',
					name: 'backend/tests/acceptance/test_us58.py::test_x',
					result: 'no result yet',
					file: 'backend/tests/acceptance/test_us58.py'
				},
				{ repo, target: 'iter-4', junit }
			)
		).toEqual({ source: `${blob}backend/tests/acceptance/test_us58.py`, run: undefined });
	});
});

const ac = (id: string, tests: Report['stories'][0]['acs'][0]['tests'], live = true) => ({
	id,
	superseded: !live,
	live,
	manual: null,
	tests
});
const passed = [
	{ suite: 'e2e', name: 'a.spec.ts › t', result: 'passed', file: 'frontend/e2e/a.spec.ts' }
];
const failed = [
	{ suite: 'e2e', name: 'a.spec.ts › u', result: 'failed', file: 'frontend/e2e/a.spec.ts' }
];
const stories: Report['stories'] = [
	{
		id: 'US1',
		title: 'One',
		status: 'Done',
		stretch: false,
		frontmatter: { epic: 'E1', outcome: 'O1' },
		acs: [ac('1.1', passed), ac('1.2', []), ac('1.3', [], false)]
	},
	{
		id: 'US2',
		title: 'Two',
		status: 'Next',
		stretch: false,
		frontmatter: { epic: 'E2', outcome: 'O1' },
		acs: [ac('2.1', failed)]
	},
	{
		id: 'US3',
		title: 'Three',
		status: 'Done',
		stretch: false,
		frontmatter: { epic: 'E2', outcome: 'O2' },
		acs: [ac('3.1', passed)]
	}
];
describe('coverage', () => {
	const report = { stories, junit: {} };

	it('counts the live ACs of Done stories with a test, as the home row does', () => {
		expect(coverage(report).done).toEqual({ tested: 2, total: 3 });
	});

	it('counts each test once, however many ACs name it, and how many passed', () => {
		const twice = { ...report, stories: [...stories, { ...stories[2], id: 'US4' }] };
		expect(coverage(twice).tests).toEqual({ passed: 1, total: 2 });
	});

	it('gives each story its live ACs tested of total, and each AC its tests counted per suite', () => {
		const [one, two] = coverage(report).stories;
		expect(one).toMatchObject({ id: 'US1', tested: 1, total: 2 });
		expect(one.acs.map((a) => [a.id, a.counts])).toEqual([
			['1.1', { e2e: 1 }],
			['1.2', {}]
		]);
		expect(two.acs[0]).toMatchObject({ id: '2.1', result: 'failing' });
		expect(one.acs[0].result).toBe('passed');
	});

	it('lists the live untested ACs of Done stories as gaps, and drops stories with no live AC', () => {
		const retired = { ...stories[0], id: 'US5', acs: [ac('5.1', [], false)] };
		const shown = coverage({ ...report, stories: [...stories, retired] });
		expect(shown.gaps.map((g) => `${g.story.id}:${g.ac.id}`)).toEqual(['US1:1.2']);
		expect(shown.stories.map((s) => s.id)).toEqual(['US1', 'US2', 'US3']);
	});
});
