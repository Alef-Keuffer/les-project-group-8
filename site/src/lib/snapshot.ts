// The GitHub snapshot, `snapshot.json` next to the other views: what scripts/github_snapshot.py writes at publish
// time, frozen with the tag (#647). These types are its format; docs/pipeline.md ("GitHub snapshot") describes it.
// Every part is null when it could not be read, its reason under `errors`: the page shows that as a gap.

export type Pull = {
	number: number;
	title: string;
	url: string;
	state: 'OPEN' | 'CLOSED' | 'MERGED';
	draft: boolean;
	/** The branch it merges into. */
	base: string;
	author: string;
	/** Distinct logins that approved it, never its author. */
	approvers: string[];
	created: string;
	merged: string | null;
	closed: string | null;
};

export type Issue = {
	number: number;
	title: string;
	url: string;
	state: 'OPEN' | 'CLOSED';
	stateReason: string | null;
	type: string | null;
	labels: string[];
	assignees: string[];
	author: string;
	created: string;
	closed: string | null;
};

/** An issue on the iteration's board (tag iter-N: board N; staging: the open one). */
export type BoardItem = {
	number: number;
	title: string;
	url: string;
	type: string | null;
	state: 'OPEN' | 'CLOSED';
	status: string | null;
	estimate: number | null;
	assignees: string[];
};

/** A GitHub Actions run on `staging` or `main`. */
export type Run = {
	id: number;
	workflow: string;
	branch: string;
	event: string;
	status: string;
	conclusion: string | null;
	sha: string;
	created: string;
	url: string;
};

export type Snapshot = {
	version: 1;
	ref: string;
	repo: string;
	/** The previous iter tag: where the window and the compare start; null before the first tag. */
	base: string | null;
	/** The window, ISO UTC: the base tag's commit to the published commit. Pulls and issues are inside it. */
	since: string | null;
	until: string;
	taken: string;
	errors: Partial<Record<'pulls' | 'issues' | 'board' | 'runs' | 'compare' | 'rules', string>>;
	/** Created or closed in the window. */
	pulls: Pull[] | null;
	issues: Issue[] | null;
	board: { number: number; title: string; url: string; items: BoardItem[] } | null;
	/** Created in the window. */
	runs: Run[] | null;
	compare: {
		base: string;
		head: string;
		aheadBy: number;
		total: number;
		url: string;
		commits: { sha: string; author: string; date: string; message: string }[];
	} | null;
	/** The rules in force on each branch (`GET /repos/{repo}/rules/branches/{branch}`), as GitHub returns them. */
	rules: Record<
		'main' | 'staging',
		{ type: string; parameters?: Record<string, unknown> }[]
	> | null;
};

const day = (iso: string) => iso.slice(0, 10);

/**
 * The Repository health figures: the pull requests merged in the window, how many someone other than the author
 * approved, their authors, and the merges per day from the window's first day to its last. Null without pulls.
 */
export function health(s: Snapshot) {
	if (!s.pulls) return null;
	const merged = s.pulls
		.filter(
			(p): p is Pull & { merged: string } => p.merged !== null && (!s.since || p.merged >= s.since)
		)
		.sort((a, b) => a.merged.localeCompare(b.merged));
	const first = s.since ? day(s.since) : merged.length ? day(merged[0].merged) : day(s.until);
	const days: { day: string; pulls: Pull[] }[] = [];
	for (
		let d = new Date(first);
		day(d.toISOString()) <= day(s.until);
		d.setUTCDate(d.getUTCDate() + 1)
	) {
		const iso = day(d.toISOString());
		days.push({ day: iso, pulls: merged.filter((p) => day(p.merged) === iso) });
	}
	return {
		merged,
		approved: merged.filter((p) => p.approvers.length).length,
		authors: [...new Set(merged.map((p) => p.author))].sort(),
		unapproved: merged.filter((p) => !p.approvers.length),
		days
	};
}
