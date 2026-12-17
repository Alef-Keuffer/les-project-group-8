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
	/** The link the "Do differently" row gives for its problem. */
	evidence: string | null;
	owner: string | null;
	/** The older ids this action carries forward (a `Partly` or `Not done` item). */
	carriedFrom: string[];
	/** The retrospective that names the action. */
	source: string;
	outcome: { status: string; evidence: string; href: string } | null;
	/** The compare where the action's change shows, or null while its iteration is the latest. */
	compare: string | null;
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

type At = { repo: string; target: string };

/** A retrospective's permalink at `at.target`, and an inline Markdown renderer whose relative links point there. */
function reader(retro: Retro, at: At) {
	const here = { ...at, path: retro.path };
	const marked = new Marked({
		gfm: true,
		walkTokens(token) {
			if (token.type === 'link') token.href = permalink(token.href, here);
		}
	});
	return {
		here,
		marked,
		source: `https://github.com/${at.repo}/blob/${at.target}/${retro.path}`,
		inline: (text: string) => (marked.parseInline(text) as string).trim()
	};
}

/** A template placeholder such as `<one sentence>` or `I4-DD<k>`, which records nothing. */
const placeholder = (text: string) => /<[^>]+>/.test(text.replace(/<a id="[^"]*"><\/a>/g, ''));

/**
 * The retrospective chain (grilling Q4, Q5): every action in a "Do differently" table, and every previous action a
 * "What went well" table rates, in id order. Format: docs/templates/retrospective.md. Relative links become
 * permalinks at `at.target`; a placeholder row (`<one sentence>`) or outcome (`_To fill at the review_`) is skipped.
 * An action's `compare` is its `iter-N...iter-(N+1)` compare, up to `at.target` while N+1 is the latest
 * retrospective's iteration (its tag may not exist yet), and null for the latest retrospective's own actions.
 */
export function retroChain(retros: Retro[], at: At): Action[] {
	const actions = new Map<string, Action>();
	const get = (id: string, fallback: () => Action) => {
		if (!actions.has(id)) actions.set(id, fallback());
		return actions.get(id)!;
	};
	for (const retro of retros) {
		const { here, marked, source, inline } = reader(retro, at);
		const tokens = marked.lexer(retro.text) as Tokens.Generic[];

		for (const row of table(tokens, 'what did not go well')?.rows ?? []) {
			const [idCell, problem, evidence, action, owner] = row.map((cell) => cell.text.trim());
			const [id] = ids(idCell);
			if (!id || placeholder(problem)) continue;
			const entry = get(id, () => ({ id, iteration: retro.iteration, outcome: null }) as Action);
			Object.assign(entry, {
				action: inline(action ?? ''),
				problem: inline(problem),
				evidence: evidence && !placeholder(evidence) ? inline(evidence) : null,
				owner: owner && !placeholder(owner) ? inline(owner) : null,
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
				evidence: null,
				owner: null,
				carriedFrom: [],
				source: named ? permalink(named[1], here) : source,
				outcome: null,
				compare: null
			}));
			if (OUTCOMES.includes(status))
				entry.outcome = {
					status,
					evidence: inline(evidence ?? ''),
					href: `${source}#what-went-well`
				};
		}
	}
	const latest = Math.max(...retros.map((r) => r.iteration));
	const compare = (n: number) =>
		n >= latest
			? null
			: `https://github.com/${at.repo}/compare/iter-${n}...${n + 1 < latest ? `iter-${n + 1}` : at.target}`;
	const order = (id: string) =>
		id.replace(ID, (_, n, k) => `${n.padStart(4, '0')}.${k.padStart(4, '0')}`);
	return [...actions.values()]
		.map((a) => ({ ...a, compare: compare(a.iteration) }))
		.sort((a, b) => order(a.id).localeCompare(order(b.id)));
}

/** A retrospective's closing `**Next action:**` line, as inline HTML. */
export type NextAction = { iteration: number; text: string; source: string };

/** The next action of the latest retrospective that names a real one (not the template's), or null. */
export function nextAction(retros: Retro[], at: At): NextAction | null {
	for (const retro of [...retros].sort((a, b) => b.iteration - a.iteration)) {
		// The line may wrap: the paragraph runs to the next blank line.
		const match = /^\*\*Next action:\*\*\s*((?:.+\n?)+)/m.exec(retro.text);
		const text = match?.[1].replace(/\s+/g, ' ').trim();
		if (!text || placeholder(text)) continue;
		const { source, inline } = reader(retro, at);
		return { iteration: retro.iteration, text: inline(text), source };
	}
	return null;
}
