import type { RouteId } from '$app/types';
import type { Section } from './claim.ts';

/** A site page that drills into a line's evidence, by its route id (one without parameters, so `resolve` takes it alone). */
export type Page = { route: Exclude<RouteId, `${string}[${string}`>; label: string };

/**
 * One line of the staff's grading sheet (docs/evaluation.md, "The ten lines"). `claimHeading` is the claim's `##`
 * section that holds the line's evidence, matched in any case; `key` names the line in URLs and code.
 */
export type Line = {
	n: number | null;
	key: string;
	title: string;
	claimHeading: string;
	pages: Page[];
};

/** The ten lines in sheet order, then Product Delivery, which only the Finale's claim has (grilling decision 6). */
export const LINES: Line[] = [
	{
		n: 1,
		key: 'vision',
		title: 'Product Vision',
		claimHeading: 'Product Vision',
		pages: [{ route: '/lines/vision', label: 'Product Vision page' }]
	},
	{
		n: 2,
		key: 'stories',
		title: 'User Stories',
		claimHeading: 'User Stories',
		pages: [{ route: '/lines/stories', label: 'User Stories page' }]
	},
	{
		n: 3,
		key: 'acceptance',
		title: 'Acceptance Tests',
		claimHeading: 'Acceptance Tests',
		pages: [{ route: '/lines/acceptance', label: 'Acceptance Tests page' }]
	},
	{
		n: 4,
		key: 'unit',
		title: 'Unit Tests',
		claimHeading: 'Unit Tests',
		pages: [{ route: '/lines/unit', label: 'Unit Tests page' }]
	},
	{
		n: 5,
		key: 'retrospective',
		title: 'Sprint Retrospective',
		claimHeading: 'Sprint Retrospective',
		pages: [{ route: '/lines/retrospective', label: 'Sprint Retrospective page' }]
	},
	{
		n: 6,
		key: 'increment',
		title: 'Product Increment',
		claimHeading: 'Product Increment',
		pages: [{ route: '/lines/increment', label: 'Product Increment page' }]
	},
	{
		n: 7,
		key: 'environments',
		title: 'Staging/Production server',
		claimHeading: 'Staging/Production server',
		pages: [{ route: '/lines/environments', label: 'Staging/Production page' }]
	},
	{
		n: 8,
		key: 'ci',
		title: 'CI/CD',
		claimHeading: 'CI/CD',
		pages: [{ route: '/lines/ci', label: 'CI/CD page' }]
	},
	{
		n: 9,
		key: 'repository',
		title: 'Repository health (GitHub)',
		claimHeading: 'Repository health',
		pages: [{ route: '/lines/repository', label: 'Repository health page' }]
	},
	{
		n: 10,
		key: 'ai',
		title: 'AI critique',
		claimHeading: 'AI critique',
		pages: [{ route: '/lines/ai', label: 'AI critique page' }]
	},
	{
		n: null,
		key: 'delivery',
		title: 'Product Delivery',
		claimHeading: 'Product Delivery',
		pages: []
	}
];

/** A line with its claim section, or null when the claim has none: a gap the page states. */
export type Row = { line: Line; section: Section | null };

/**
 * The claim's sections laid out as the sheet's lines. Every line gets a row (Product Delivery only when the claim
 * has that section); a section that matches no line comes back in `unmatched`, so the page can show it.
 */
export function ledger(sections: Section[]): { rows: Row[]; unmatched: Section[] } {
	const named = sections.filter((s) => s.title !== null);
	const find = (line: Line) =>
		named.find((s) => s.title!.trim().toLowerCase() === line.claimHeading.toLowerCase()) ?? null;
	const rows = LINES.map((line) => ({ line, section: find(line) })).filter(
		(row) => row.line.n !== null || row.section
	);
	const used = new Set(rows.map((row) => row.section));
	return { rows, unmatched: named.filter((s) => !used.has(s)) };
}

/**
 * What each numbered line's "Look for" paragraph in docs/evaluation.md asks the staff to check, by line number, as one
 * line of text without its label.
 */
export function lookFor(evaluation: string): Map<number, string> {
	const found = new Map<number, string>();
	let n: number | null = null;
	for (const block of evaluation.split(/\n\s*\n/)) {
		const heading = /^###\s+(?:(\d+)\.\s)?/.exec(block);
		if (heading) n = heading[1] ? Number(heading[1]) : null;
		else if (n !== null && block.startsWith('Look for: '))
			found.set(
				n,
				block
					.slice('Look for: '.length)
					.replace(/\s*\n\s*/g, ' ')
					.trim()
			);
	}
	return found;
}
