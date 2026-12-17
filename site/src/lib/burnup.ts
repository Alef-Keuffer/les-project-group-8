/** One tag's MVP progress: stories Done out of the stories in scope (grilling Q25). */
export type Progress = { done: number; total: number };

/** `progress` in traceability.json (docs/pipeline.md, "The JSON output"). */
export type Published = { available: boolean; overall: Progress & { unknown: number } };

const HEADING = /^### US\d+:.* [—-] (Done|Next|Later|Obsolete|In progress)\b/gm;

/**
 * Progress from an iteration 0–3 user-stories document's frozen `### USn: title — Status` headings, or null when
 * it has none. Those stories have no `outcome` or `stretch` label, so the scope is every story not Obsolete or Later.
 */
export function frozenProgress(markdown: string): Progress | null {
	const statuses = [...markdown.matchAll(HEADING)].map((m) => m[1]);
	if (!statuses.length) return null;
	const inScope = statuses.filter((s) => s !== 'Obsolete' && s !== 'Later');
	return { done: inScope.filter((s) => s === 'Done').length, total: inScope.length };
}

/** "N of M stories", never a bare percentage; no figure while a story in scope is Unknown (as traceability.py writes it). */
export function headline(progress: Published | undefined): string {
	if (!progress) return 'not available';
	const { done, total, unknown } = progress.overall;
	return progress.available
		? `${done} of ${total} stories`
		: `not available, ${unknown} stories Unknown`;
}
