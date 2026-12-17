// The shape of scripts/traceability.py --json (docs/pipeline.md "The JSON output"), as far as the explorer reads it.
export type Test = { suite: string; name: string; result: string; file: string };
export type Ac = {
	id: string;
	superseded: boolean;
	live: boolean;
	manual: string | null;
	tests: Test[];
};
export type Story = {
	id: string;
	title: string;
	status: string;
	stretch: boolean;
	frontmatter: Record<string, unknown> & { outcome?: string; epic?: string };
	acs: Ac[];
};
export type Origin = {
	key: string | null;
	run_id: string | null;
	head_sha: string | null;
	event: string | null;
};
export type Report = { stories: Story[]; junit: Record<string, Origin> };

/** The test's source file at target, and the CI run its result came from (none for "no result yet"). */
export function testLinks(
	test: Test,
	{ repo, target, junit }: { repo: string; target: string; junit: Record<string, Origin> }
) {
	const runId = test.result !== 'no result yet' && junit[test.suite]?.run_id;
	return {
		source: `https://github.com/${repo}/blob/${target}/${test.file}`,
		run: runId ? `https://github.com/${repo}/actions/runs/${runId}` : undefined
	};
}

/** An AC as the line page shows it: its tests counted per suite, and whether they all passed (null with no test). */
export type AcCoverage = Ac & {
	counts: Record<string, number>;
	result: 'passed' | 'failing' | null;
};
export type StoryCoverage = Omit<Story, 'acs'> & {
	acs: AcCoverage[];
	tested: number;
	total: number;
};

/**
 * The Acceptance Tests line in figures: each story with a live AC, its live ACs tested of total; the live ACs of Done
 * stories with a test (the home row's figure); every distinct test and how many passed; and the gaps, the live ACs of
 * Done stories with no test.
 */
export function coverage(report: Report) {
	const stories: StoryCoverage[] = report.stories
		.map((story) => {
			const acs = story.acs
				.filter((ac) => ac.live)
				.map((ac) => {
					const counts: Record<string, number> = {};
					for (const t of ac.tests) counts[t.suite] = (counts[t.suite] ?? 0) + 1;
					const passed = ac.tests.every((t) => t.result === 'passed');
					return {
						...ac,
						counts,
						result: ac.tests.length ? (passed ? ('passed' as const) : ('failing' as const)) : null
					};
				});
			return { ...story, acs, tested: acs.filter((ac) => ac.result).length, total: acs.length };
		})
		.filter((story) => story.total);
	const done = stories.filter((story) => story.status === 'Done');
	const tests = new Map(
		stories.flatMap((s) => s.acs.flatMap((ac) => ac.tests.map((t) => [`${t.suite} ${t.name}`, t])))
	);
	return {
		stories,
		done: {
			tested: done.reduce((n, s) => n + s.tested, 0),
			total: done.reduce((n, s) => n + s.total, 0)
		},
		tests: {
			passed: [...tests.values()].filter((t) => t.result === 'passed').length,
			total: tests.size
		},
		gaps: done.flatMap((story) => story.acs.filter((ac) => !ac.result).map((ac) => ({ story, ac })))
	};
}
