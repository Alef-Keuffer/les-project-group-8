import { parse } from 'yaml';
import type { Run, Snapshot } from './snapshot.ts';

// The Staging/Production and CI/CD line pages (#654) read the pipeline from its sources at the tag: the workflow
// files, render.yaml, and the branch rules and runs in the frozen GitHub snapshot (docs/pipeline.md).

/** A GitHub Actions workflow file: its triggers, the branches a push to which runs it, and its job ids. */
export type Workflow = {
	file: string;
	name: string;
	triggers: string[];
	branches: string[];
	jobs: string[];
};

export function workflow(file: string, text: string): Workflow {
	const doc = parse(text) ?? {};
	const on = doc.on ?? {};
	const triggers = typeof on === 'string' ? [on] : Array.isArray(on) ? on : Object.keys(on);
	return {
		file,
		name: doc.name ?? file,
		triggers,
		branches: on.push?.branches ?? [],
		jobs: Object.keys(doc.jobs ?? {})
	};
}

/** What deploys from `branch`: the deploy workflows (a job named `deploy`) a push runs, and render.yaml's services. */
export function deploys(branch: string, workflows: Workflow[], render: string) {
	const services: { name: string; branch: string }[] = parse(render)?.services ?? [];
	return {
		workflows: workflows.filter((w) => w.jobs.includes('deploy') && w.branches.includes(branch)),
		services: services.filter((s) => s.branch === branch).map((s) => s.name)
	};
}

type Rule = NonNullable<Snapshot['rules']>['main'][number];

/**
 * A branch's required status checks, each with the pull-request workflows that have a job of that name (a check is
 * a job run on the pull request), and the approvals it needs.
 */
export function requiredChecks(rules: Rule[], workflows: Workflow[]) {
	const param = <T>(type: string, key: string) =>
		rules.find((r) => r.type === type)?.parameters?.[key] as T | undefined;
	const checks = param<{ context: string }[]>('required_status_checks', 'required_status_checks');
	return {
		approvals: param<number>('pull_request', 'required_approving_review_count') ?? 0,
		checks: (checks ?? []).map(({ context }) => ({
			context,
			workflows: workflows.filter(
				(w) => w.triggers.includes('pull_request') && w.jobs.includes(context)
			)
		}))
	};
}

/** Each workflow's runs, newest first. GitHub names a run by the workflow's name, or by its path when it has none. */
export function workflowRuns(runs: Run[], workflows: Workflow[]) {
	const sorted = [...runs].sort((a, b) => b.created.localeCompare(a.created));
	return new Map(
		workflows.map((w) => [
			w.file,
			sorted.filter((r) => r.workflow === w.name || r.workflow === w.file)
		])
	);
}
