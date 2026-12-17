import { Marked, type Tokens } from 'marked';
import { permalink } from './claim.ts';

/** A retrospective in this checkout: `docs/iterations/N/i0N.d009-retrospective.md`. */
export type Retro = { iteration: number; path: string; text: string };

/** One `I<N>-DD<k>` action and, once iteration N+1's retrospective rates it, its outcome. Text fields are inline HTML. */
export type Action = {
	id: string;
	iteration: number;
	action: string;
	problem: string | null;
	owner: string | null;
	/** The older ids this action carries forward (a `Partly` or `Not done` item). */
	carriedFrom: string[];
	/** The retrospective that names the action. */
	source: string;
	outcome: { status: string; evidence: string; href: string } | null;
};

const ID = /I(\d+)-DD(\d+)/g;
const OUTCOMES = ['Done', 'Partly', 'Not done'];

/** The first table after the `##` heading that starts with `title` (any case). */
function table(tokens: Tokens.Generic[], title: string): Tokens.Table | undefined {
	const start = tokens.findIndex(
		(t) => t.type === 'heading' && t.depth === 2 && t.text.toLowerCase().startsWith(title)
	);
	if (start < 0) return undefined;
	for (const token of tokens.slice(start + 1)) {
		if (token.type === 'heading' && token.depth <= 2) return undefined;
		if (token.type === 'table') return token as Tokens.Table;
	}
}

const ids = (text: string) => [...new Set([...text.matchAll(ID)].map((m) => m[0]))];

/**
 * The retrospective chain (grilling Q4, Q5): every action in a "Do differently" table, and every previous action a
 * "What went well" table rates, in id order. Format: docs/templates/retrospective.md. Relative links become
 * permalinks at `at.target`; a placeholder row (`<one sentence>`) or outcome (`_To fill at the review_`) is skipped.
 */
export function retroChain(retros: Retro[], at: { repo: string; target: string }): Action[] {
	const actions = new Map<string, Action>();
	const get = (id: string, fallback: () => Action) => {
		if (!actions.has(id)) actions.set(id, fallback());
		return actions.get(id)!;
	};
	for (const retro of retros) {
		const here = { ...at, path: retro.path };
		const source = `https://github.com/${at.repo}/blob/${at.target}/${retro.path}`;
		const marked = new Marked({
			gfm: true,
			walkTokens(token) {
				if (token.type === 'link') token.href = permalink(token.href, here);
			}
		});
		const inline = (text: string) => (marked.parseInline(text) as string).trim();
		const tokens = marked.lexer(retro.text) as Tokens.Generic[];

		for (const row of table(tokens, 'what did not go well')?.rows ?? []) {
			const [idCell, problem, , action, owner] = row.map((cell) => cell.text.trim());
			const [id] = ids(idCell);
			if (!id || /^<.*>$/.test(problem)) continue;
			const entry = get(id, () => ({ id, iteration: retro.iteration, outcome: null }) as Action);
			Object.assign(entry, {
				action: inline(action ?? ''),
				problem: inline(problem),
				owner: owner ? inline(owner) : null,
				carriedFrom: ids(row.map((cell) => cell.text).join(' ')).filter((other) => other !== id),
				source
			});
		}

		for (const row of table(tokens, 'what went well')?.rows ?? []) {
			const [idCell, status, evidence] = row.map((cell) => cell.text.trim());
			const [id] = ids(idCell);
			if (!id) continue;
			// `[I3-DD1](link): summary`: the link is the action's own row, the summary its text.
			const named = /^\[`?I\d+-DD\d+`?\]\(([^)\s]+)\):?\s*(.*)$/.exec(idCell);
			const entry = get(id, () => ({
				id,
				iteration: Number(id.replace(ID, '$1')),
				action: inline(named?.[2] ?? ''),
				problem: null,
				owner: null,
				carriedFrom: [],
				source: named ? permalink(named[1], here) : source,
				outcome: null
			}));
			if (OUTCOMES.includes(status))
				entry.outcome = {
					status,
					evidence: inline(evidence ?? ''),
					href: `${source}#what-went-well`
				};
		}
	}
	const order = (id: string) =>
		id.replace(ID, (_, n, k) => `${n.padStart(4, '0')}.${k.padStart(4, '0')}`);
	return [...actions.values()].sort((a, b) => order(a.id).localeCompare(order(b.id)));
}
