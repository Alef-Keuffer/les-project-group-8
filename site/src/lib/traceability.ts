// The shape of scripts/traceability.py --json (docs/pipeline.md "The JSON output"), as far as the explorer reads it.
export type Test = { suite: string; name: string; result: string };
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
	frontmatter: Record<string, string>;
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
	// A scanned name starts with the repo path; a JUnit name with pytest's dotted classname or Playwright's spec file.
	let [file] = test.name.split(test.suite === 'backend' ? '::' : ' › ');
	if (test.suite === 'backend' && !file.endsWith('.py')) {
		const parts = file.split('.');
		while (!parts.at(-1)!.startsWith('test')) parts.pop(); // a test class follows its module
		file = `backend/${parts.join('/')}.py`;
	} else if (test.suite === 'e2e' && !file.startsWith('frontend/')) {
		file = `frontend/e2e/${file}`;
	}
	const runId = test.result !== 'no result yet' && junit[test.suite]?.run_id;
	return {
		source: `https://github.com/${repo}/blob/${target}/${file}`,
		run: runId ? `https://github.com/${repo}/actions/runs/${runId}` : undefined
	};
}

export type Filter = { outcome: string; epic: string; gapsOnly: boolean };

/** The stories of the outcome and epic ('' for any); for gaps only, just the live ACs with no test, and their stories. */
export function filterStories(stories: Story[], { outcome, epic, gapsOnly }: Filter) {
	return stories
		.filter(
			(s) =>
				(!outcome || s.frontmatter.outcome === outcome) && (!epic || s.frontmatter.epic === epic)
		)
		.map((s) => (gapsOnly ? { ...s, acs: s.acs.filter((ac) => ac.live && !ac.tests.length) } : s))
		.filter((s) => !gapsOnly || s.acs.length);
}
