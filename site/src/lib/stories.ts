import type { BoardItem } from './snapshot.ts';
import type { Story } from './traceability.ts';

/** A story on the iteration's board, with what the grading sheet looks for (docs/evaluation.md, line 2). */
export type BoardStory = {
	id: string;
	number: number;
	title: string;
	url: string;
	status: string | null;
	assignees: string[];
	estimate: number | null;
	/** The story file's `outcome`, from traceability.json; null when it names none. */
	outcome: string | null;
	/** Its live acceptance criteria; 0 means the Acceptance Tests page has no entry for it. */
	acs: number;
};

const STORY = /^(US\d+):\s*(.*)$/;

/**
 * The stories in this increment: the board's issues titled `USn: …` (a story's Tasks are `USn Part: …`, epics
 * `En: …`), joined by id to traceability.json. Those closed as not planned are `dropped`, not in the increment;
 * each kept story lacking an assignee, an estimate, an MVP outcome or acceptance tests is a gap.
 */
export function increment(board: BoardItem[], stories: Story[]) {
	const rows = board.flatMap((item): (BoardStory & { dropped: boolean })[] => {
		const m = STORY.exec(item.title);
		if (!m) return [];
		const story = stories.find((s) => s.id === m[1]);
		return [
			{
				id: m[1],
				number: item.number,
				title: m[2],
				url: item.url,
				status: item.status,
				assignees: item.assignees,
				estimate: item.estimate,
				outcome: story?.frontmatter.outcome ?? null,
				acs: story?.acs.filter((ac) => ac.live).length ?? 0,
				dropped: item.status === 'Not Planned'
			}
		];
	});
	const strip = ({ dropped: _, ...s }: BoardStory & { dropped: boolean }): BoardStory => s;
	const kept = rows.filter((r) => !r.dropped).map(strip);
	return {
		stories: kept,
		dropped: rows.filter((r) => r.dropped).map(strip),
		gaps: kept
			.map((s) => ({
				id: s.id,
				missing: [
					!s.assignees.length && 'assignee',
					s.estimate === null && 'estimate',
					!s.outcome && 'MVP outcome',
					!s.acs && 'acceptance tests'
				].filter((x): x is string => !!x)
			}))
			.filter((g) => g.missing.length)
	};
}

type Cell = { items: number; done: number; points: number; pointsDone: number };
type Kinds = Record<'value' | 'enabling' | 'bugs' | 'unclassified', Cell>;
/** As much of an iterations.json entry (scripts/iteration_panel.py) as the velocity reads. */
export type Iteration = {
	iteration: number;
	board: number;
	url: string;
	points: boolean;
	groups: { planned: Kinds; added: Kinds } | { all: Kinds };
};

/**
 * Velocity per iteration, 0 to the last board: done of committed (planned and added), in the board's `Estimate`
 * points from iteration 3 and in items before, so bars in different units are not comparable. An iteration without
 * a board has unit null. Each earlier iteration links its claim on its tag; the last one is this build's own.
 */
export function velocity(iterations: Iteration[], repo: string) {
	const last = Math.max(0, ...iterations.map((it) => it.iteration));
	return Array.from({ length: last + 1 }, (_, n) => {
		const it = iterations.find((i) => i.iteration === n);
		const cells = it
			? Object.values(it.groups).flatMap((kinds: Kinds) => Object.values(kinds))
			: [];
		const sum = (f: (c: Cell) => number) => cells.reduce((t, c) => t + f(c), 0);
		return {
			iteration: n,
			unit: it ? (it.points ? ('points' as const) : ('items' as const)) : null,
			done: sum((c) => (it?.points ? c.pointsDone : c.done)),
			total: sum((c) => (it?.points ? c.points : c.items)),
			claim:
				n < last ? `https://github.com/${repo}/blob/iter-${n}/docs/iterations/${n}/CLAIM.md` : null
		};
	});
}
