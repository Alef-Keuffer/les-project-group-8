/** One tag's MVP progress: stories Done out of the stories in scope (grilling Q25). */
export type Progress = { done: number; total: number };

/** `progress` in traceability.json (docs/pipeline.md, "The JSON output"). */
export type Published = { available: boolean; overall: Progress & { unknown: number } };

const HEADING = /^### (US\d+):.* [—-] (Done|Next|Later|Obsolete|In progress)\b/gm;

/** The ids of the story files (docs/stories/USn.md) whose frontmatter has an `outcome`. */
export function withOutcome(storyFiles: string[]): Set<string> {
	return new Set(
		storyFiles.flatMap((text) => {
			const front = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? '';
			const id = /^id:\s*(\S+)/m.exec(front)?.[1];
			return id && /^outcome:\s*\S/m.test(front) ? [id] : [];
		})
	);
}

/**
 * Progress from an iteration 0–3 user-stories document's frozen `### USn: title — Status` headings, or null when
 * it has none. The scope is Q25's: each story with an `outcome` in today's story file (`withOutcome`), not
 * Obsolete or Later. `stretch` is a GitHub label, not in the files, so it is not applied.
 */
export function frozenProgress(markdown: string, outcomes: Set<string>): Progress | null {
	const stories = [...markdown.matchAll(HEADING)];
	if (!stories.length) return null;
	const inScope = stories
		.filter(([, id, status]) => outcomes.has(id) && status !== 'Obsolete' && status !== 'Later')
		.map(([, , status]) => status);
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
