import { Marked, type Token } from 'marked';
import type { ClaimAt } from './claim.ts';
import { renderDocument, type Site } from './document.ts';

type Part = { title: string; html: string };

/**
 * The parts of a document that `pick` names, rendered by the document renderer so links and chips match its page.
 * `pick` sees each block with its `##` and `###` headings and returns the part it belongs to, or null to drop it.
 */
function parts(
	markdown: string,
	at: ClaimAt,
	site: Site | undefined,
	pick: (h2: string, h3: string | null, token: Token) => string | null
): Part[] {
	const tokens = new Marked({ gfm: true }).lexer(markdown);
	const chunks = new Map<string, string[]>();
	let h2 = '';
	let h3: string | null = null;
	for (const token of tokens) {
		if (token.type === 'heading' && token.depth <= 2) [h2, h3] = [token.text, null];
		else if (token.type === 'heading' && token.depth === 3) h3 = token.text;
		// The board ends at its rule; what follows is the licence note.
		else if (token.type === 'hr') h3 = null;
		else {
			const part = pick(h2, h3, token);
			if (part) chunks.set(part, [...(chunks.get(part) ?? []), token.raw]);
		}
	}
	if (!chunks.size) return [];
	// Reference-style links are defined once at the end of the document; each part needs them.
	const defs = Object.entries(tokens.links).map(([label, { href }]) => `[${label}]: ${href}`);
	const md = [...chunks].map(([title, raws]) => `## ${title}\n\n${raws.join('')}\n`).join('\n');
	return renderDocument(`${md}\n${defs.join('\n')}\n`, at, site).sections.map(
		({ title, html }) => ({ title, html })
	);
}

/** The Product Vision Board's fields (`###` under `## Product Vision Board`, without the template's prompts), and the non-goals. */
export function visionBoard(
	markdown: string,
	at: ClaimAt,
	site?: Site
): { fields: Part[]; nonGoals: string | null } {
	const NON_GOALS = 'Non-goals';
	const all = parts(markdown, at, site, (h2, h3, token) =>
		/^non-goals$/i.test(h2.trim())
			? NON_GOALS
			: /^product vision board$/i.test(h2.trim()) && h3 && token.type !== 'blockquote'
				? h3
				: null
	);
	return {
		fields: all.filter((p) => p.title !== NON_GOALS),
		nonGoals: all.find((p) => p.title === NON_GOALS)?.html ?? null
	};
}

/** The MVP's outcomes: the list in its `## MVP Outcomes` section and its length, or null when it has none. */
export function mvpOutcomes(
	markdown: string,
	at: ClaimAt,
	site?: Site
): { html: string; count: number } | null {
	let count = 0;
	const [part] = parts(markdown, at, site, (h2, h3, token) => {
		if (!/^mvp outcomes/i.test(h2) || h3 || token.type !== 'list') return null;
		count += token.items.length;
		return 'Outcomes';
	});
	return part ? { html: part.html, count } : null;
}

/** One decision record of `docs/adr/`, as the Product Vision page's ADR index lists it. */
export type Adr = {
	n: number;
	path: string;
	title: string;
	/** The frontmatter's `status:`, else a "superseded by" banner, else "accepted". */
	status: string;
	/** The ADR that superseded this one, wholly or in part. */
	supersededBy: number | null;
};

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;
const BANNER = /^>\s*((?:partly\s+)?superseded by)\s+\[?ADR[ -]?(\d+)/im;

/** The ADR at `path` from its Markdown. Not every ADR has frontmatter (docs/adr/0002 has, 0003 has only a banner). */
export function adr(path: string, markdown: string): Adr {
	const front = FRONTMATTER.exec(markdown);
	const status = front && /^status:\s*(.+)$/m.exec(front[1])?.[1].trim();
	const banner = BANNER.exec(markdown);
	const text =
		status ??
		(banner ? `${banner[1].toLowerCase()} ADR ${banner[2].padStart(4, '0')}` : 'accepted');
	const by = /superseded by ADR[ -]?(\d+)/i.exec(text);
	return {
		n: Number(/(\d+)-[^/]*$/.exec(path)?.[1]),
		path,
		title: /^# (.+)$/m.exec(markdown)?.[1].trim() ?? path.split('/').pop()!,
		status: text,
		supersededBy: by ? Number(by[1]) : null
	};
}
