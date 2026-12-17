import { describe, expect, it } from 'vitest';
import { testingPath, testingReport } from './unit.ts';

// Cut down from docs/testing.md: the policy, its known gaps, and the two coverage tables.
const doc = `# How to run tests

## Summary

Five layers.

## Testing policy

The decisions behind this policy are in the grilling record.

### Not tested, and why

| Excluded | Config | Covered by |
| :- | :- | :- |
| \`src/lib/server/**\` | \`frontend/vite.config.ts\` | End to end |

Known gaps, each with an open issue: migration data preservation (#198) and the correct-pickers view on a resolved Bet, AC 23.1–23.3 (#208).

### Coverage

Line and branch coverage per file.

**Backend** (pytest, acceptance and integration), commit [\`07d0e1f\`](https://x/commit/07d0e1f).

| File | Statements | Line % | Branches | Branch % |
| :- | -: | -: | -: | -: |
| \`pools/service.py\` | 121 | 99% | 54 | 98% |
| \`scores/service.py\` | 66 | 100% | 30 | 100% |
| \`app.py\` | 43 | 91% | 2 | 50% |
| \`picks/models.py\` | 19 | 100% | 0 | – |
| **Total** | **739** | **99%** | **144** | **97%** |

**Frontend** (Vitest), commit [\`07d0e1f\`](https://x/commit/07d0e1f).

| File | Line % | Branch % |
| :- | -: | -: |
| \`src/lib/account.ts\` | 0% | 100% |
| \`src/lib/pool.ts\` | 100% | 100% |
| **All files** | **98%** | **92%** |

\`account.ts\` has no unit test.

## Acceptance tests

Every route.
`;

describe('testingReport', () => {
	it('reads each coverage table as a suite with its total row', () => {
		const { suites } = testingReport(doc);
		expect(suites.map((s) => s.name)).toEqual(['Backend', 'Frontend']);
		expect(suites[0].total).toEqual({ file: 'Total', line: 99, branch: 97, branches: 144 });
		expect(suites[0].files).toContainEqual({
			file: 'app.py',
			line: 91,
			branch: 50,
			branches: 2
		});
		expect(suites[0].files).toContainEqual({
			file: 'picks/models.py',
			line: 100,
			branch: null,
			branches: 0
		});
		expect(suites[1].total).toEqual({ file: 'All files', line: 98, branch: 92, branches: null });
	});

	it('names the domain services and their branch coverage, weighted by branches', () => {
		// (54 × 98% + 30 × 100%) / 84 = 82.9 of 84 branches.
		expect(testingReport(doc).services).toEqual({ files: 2, branches: 84, branch: 99 });
	});

	it('lists the known gaps the policy names, each with its issue', () => {
		expect(testingReport(doc).knownGaps).toEqual([
			{ text: 'migration data preservation', issue: 198 },
			{ text: 'the correct-pickers view on a resolved Bet, AC 23.1–23.3', issue: 208 }
		]);
	});

	it('lists the files the metrics show with no line covered', () => {
		expect(testingReport(doc).untested).toEqual([
			{ suite: 'Frontend', file: 'src/lib/account.ts' }
		]);
	});

	it('splits the policy from the coverage report, without the other sections', () => {
		const { policy, coverage } = testingReport(doc);
		expect(policy).toContain('### Not tested, and why');
		expect(policy).not.toContain('### Coverage');
		expect(policy).not.toContain('Every route');
		expect(coverage).toMatch(/^Line and branch coverage per file\./);
		expect(coverage).toContain('has no unit test');
		expect(coverage).not.toContain('Every route');
	});

	it('returns nulls and empty lists for a document with no policy', () => {
		expect(testingReport('# Tests\n\n## Running them\n\npytest\n')).toEqual({
			policy: null,
			coverage: null,
			suites: [],
			services: null,
			knownGaps: [],
			untested: []
		});
	});
});

describe('testingPath', () => {
	const repo = 'MESW-LES-2627/les-project-group-8';
	it('picks the first Markdown file in the repo the claim section links', () => {
		expect(
			testingPath(
				[
					{ text: 'run', href: `https://github.com/${repo}/actions/runs/1` },
					{
						text: 'testing policy',
						href: `https://github.com/${repo}/blob/iter-3/docs/iterations/3/i03.d004-testing.md#testing-policy`
					},
					{ text: 'other', href: `https://github.com/${repo}/blob/iter-3/docs/testing.md` }
				],
				repo
			)
		).toBe('docs/iterations/3/i03.d004-testing.md');
	});

	it('is null when the section links no document', () => {
		expect(testingPath([{ text: 'x', href: 'https://example.com/a.md' }], repo)).toBeNull();
	});
});
