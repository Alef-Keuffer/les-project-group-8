import { describe, expect, it } from 'vitest';
import { filterStories, testLinks, type Report } from './traceability.ts';

const repo = 'MESW-LES-2627/les-project-group-8';
const blob = `https://github.com/${repo}/blob/iter-4/`;

describe('testLinks', () => {
	const junit = { backend: { key: 'k', run_id: '987', head_sha: 'f00d', event: 'push' } };
	const at = { repo, target: 'iter-4', junit };

	it('links a JUnit backend test to its module at the target and to its run', () => {
		expect(
			testLinks(
				{ suite: 'backend', name: 'tests.acceptance.test_us58::test_x', result: 'passed' },
				at
			)
		).toEqual({
			source: `${blob}backend/tests/acceptance/test_us58.py`,
			run: `https://github.com/${repo}/actions/runs/987`
		});
	});

	it('drops the class from a JUnit backend classname', () => {
		expect(
			testLinks(
				{ suite: 'backend', name: 'tests.pools.test_api.TestCreate::test_x', result: 'failed' },
				at
			).source
		).toBe(`${blob}backend/tests/pools/test_api.py`);
	});

	it('links a scanned backend test to its file, with no run', () => {
		expect(
			testLinks(
				{
					suite: 'backend',
					name: 'backend/tests/acceptance/test_us58.py::Cls::test_x',
					result: 'no result yet'
				},
				{ repo, target: 'iter-4', junit: {} }
			)
		).toEqual({ source: `${blob}backend/tests/acceptance/test_us58.py`, run: undefined });
	});

	it('links JUnit and scanned e2e tests to their spec', () => {
		const e2e = { e2e: { key: 'k', run_id: '55', head_sha: 'b', event: '' } };
		expect(
			testLinks(
				{ suite: 'e2e', name: 'signup.spec.ts › group › 58.2 title', result: 'passed' },
				{ repo, target: 'iter-4', junit: e2e }
			)
		).toEqual({
			source: `${blob}frontend/e2e/signup.spec.ts`,
			run: `https://github.com/${repo}/actions/runs/55`
		});
		expect(
			testLinks(
				{ suite: 'e2e', name: 'frontend/e2e/signup.spec.ts › 58.2 title', result: 'no result yet' },
				{ repo, target: 'iter-4', junit: {} }
			).source
		).toBe(`${blob}frontend/e2e/signup.spec.ts`);
	});
});

const ac = (id: string, tests: Report['stories'][0]['acs'][0]['tests'], live = true) => ({
	id,
	superseded: !live,
	live,
	manual: null,
	tests
});
const passed = [{ suite: 'e2e', name: 'a.spec.ts › t', result: 'passed' }];
const failed = [{ suite: 'e2e', name: 'a.spec.ts › u', result: 'failed' }];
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
const ids = (shown: Report['stories']) => shown.map((s) => `${s.id}:${s.acs.map((a) => a.id)}`);

describe('filterStories', () => {
	it('keeps every story and AC with no filter', () => {
		expect(ids(filterStories(stories, { outcome: '', epic: '', gapsOnly: false }))).toEqual([
			'US1:1.1,1.2,1.3',
			'US2:2.1',
			'US3:3.1'
		]);
	});

	it('filters by outcome and by epic together', () => {
		expect(ids(filterStories(stories, { outcome: 'O1', epic: 'E2', gapsOnly: false }))).toEqual([
			'US2:2.1'
		]);
	});

	it('keeps only live untested ACs, and their stories, for gaps only', () => {
		expect(ids(filterStories(stories, { outcome: '', epic: '', gapsOnly: true }))).toEqual([
			'US1:1.2'
		]);
	});
});
