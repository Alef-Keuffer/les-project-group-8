import { lineClaim } from '#lib/line.server.ts';
import { requiredChecks, workflowRuns } from '#lib/pipeline.ts';
import { workflows } from '#lib/pipeline.server.ts';
import type { Snapshot } from '#lib/snapshot.ts';
import { view } from '#lib/views.ts';

export function load() {
	const snapshot: Snapshot | null = view('snapshot.json');
	const all = workflows();
	const runs = snapshot?.runs ? workflowRuns(snapshot.runs, all) : null;
	return {
		...lineClaim('ci'),
		workflows: all.map((w) => ({ ...w, runs: runs?.get(w.file) ?? null })),
		rules: snapshot?.rules
			? {
					staging: requiredChecks(snapshot.rules.staging ?? [], all),
					main: requiredChecks(snapshot.rules.main ?? [], all)
				}
			: null,
		snapshot: snapshot && {
			ref: snapshot.ref,
			taken: snapshot.taken,
			since: snapshot.since,
			errors: snapshot.errors
		}
	};
}
