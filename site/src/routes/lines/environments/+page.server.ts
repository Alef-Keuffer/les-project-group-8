import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root } from '#lib/env.ts';
import { environments } from '#lib/hero.ts';
import { lineClaim } from '#lib/line.server.ts';
import { deploys, requiredChecks, workflowRuns } from '#lib/pipeline.ts';
import { renderBlueprint, workflows } from '#lib/pipeline.server.ts';
import type { Snapshot } from '#lib/snapshot.ts';
import { view } from '#lib/views.ts';

/** The branch each environment runs (docs/pipeline.md, "Deployment"); the workflows and render.yaml confirm it. */
const BRANCHES = { production: 'main', staging: 'staging' } as const;

export function load() {
	const line = lineClaim('environments');
	const urls = environments(line.claim ? readFileSync(join(root, line.claim), 'utf8') : '');
	const snapshot: Snapshot | null = view('snapshot.json');
	const all = workflows();
	const blueprint = renderBlueprint();
	const envs = (['production', 'staging'] as const).map((key) => {
		const branch = BRANCHES[key];
		const deploy = deploys(branch, all, blueprint);
		const runs = workflowRuns(snapshot?.runs ?? [], deploy.workflows);
		return {
			key,
			url: urls[key],
			branch,
			...deploy,
			// The newest frontend deploy from this branch in the snapshot.
			run:
				deploy.workflows
					.flatMap((w) => runs.get(w.file) ?? [])
					.filter((r) => r.branch === branch)
					.sort((a, b) => b.created.localeCompare(a.created))[0] ?? null,
			rules: snapshot?.rules ? requiredChecks(snapshot.rules[branch] ?? [], all) : null
		};
	});
	return {
		...line,
		envs,
		snapshot: snapshot && { ref: snapshot.ref, taken: snapshot.taken, errors: snapshot.errors }
	};
}
