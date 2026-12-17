import { Marked, type Token, type Tokens, type TokensList } from 'marked';

/** Where the claim lives: its repo, the tag or commit its permalinks point at, and its path in the repo. */
export type ClaimAt = { repo: string; target: string; path: string };

export type Link = { text: string; href: string };

export type Section = {
	/** The `##` heading's text and anchor; null for the text before the first one. */
	title: string | null;
	id: string | null;
	html: string;
	/** Every link in the section, in order, after the permalink rewrite: the evidence the site shows for it. */
	links: Link[];
	/** The generated views this section expands into, rendered. */
	views: { title: string; html: string }[];
};

/**
 * Which `##` sections of the generated `views.md` each claim section expands into, by heading (any case). A missing
 * one is skipped: views.md has "Product Increment" when scripts/product_increment.py ran, else "MVP progress".
 */
export const VIEWS_FOR: Record<string, string[]> = {
	'user stories': ['Story index', 'Epic map'],
	'acceptance tests': ['AC-to-test matrix'],
	'product increment': ['Product Increment', 'MVP progress']
};

const SCHEME = /^([a-z][a-z0-9+.-]*:|\/\/|#)/i;

/** A permalink at `at.target` for a link relative to the claim, or the link unchanged when it is not relative. */
export function permalink(href: string, at: ClaimAt, kind: 'blob' | 'raw' = 'blob'): string {
	if (!href || SCHEME.test(href)) return href;
	const url = new URL(href, `https://repo.invalid/${at.path}`);
	return `https://github.com/${at.repo}/${kind}/${at.target}${url.pathname}${url.search}${url.hash}`;
}

/** The repo path a `blob` permalink of `repo` names, at any ref, decoded; null for any other link. */
export function blobPath(href: string, repo: string): string | null {
	const prefix = `https://github.com/${repo}/blob/`;
	if (!href.startsWith(prefix)) return null;
	const path = href.slice(prefix.length).split(/[?#]/)[0].split('/').slice(1).join('/');
	return path ? decodeURIComponent(path) : null;
}

/** The claim of iteration `n` at its tag `iter-n`. */
export function tagClaim(repo: string, n: number): string {
	return `https://github.com/${repo}/blob/iter-${n}/docs/iterations/${n}/CLAIM.md`;
}

/** GitHub's heading anchor: lower case, punctuation dropped, spaces to hyphens, a counter for repeats. */
export function slugger() {
	const seen = new Map<string, number>();
	return (text: string) => {
		const base = text
			.toLowerCase()
			.replace(/<[^>]*>/g, '')
			.replace(/[^\p{L}\p{N}\s_-]/gu, '')
			.trim()
			.replace(/\s/g, '-');
		const n = seen.get(base) ?? 0;
		seen.set(base, n + 1);
		return n ? `${base}-${n}` : base;
	};
}

/** Split Markdown at its `##` headings: [the text before the first, then each heading with its body]. */
export function split(tokens: TokensList): { heading: Tokens.Heading | null; body: Token[] }[] {
	const parts: { heading: Tokens.Heading | null; body: Token[] }[] = [{ heading: null, body: [] }];
	for (const token of tokens) {
		if (token.type === 'heading' && token.depth === 2)
			parts.push({ heading: token as Tokens.Heading, body: [] });
		else parts[parts.length - 1].body.push(token);
	}
	return parts;
}

/**
 * The claim's sections, rendered, each with the generated views it expands into (VIEWS_FOR).
 * Relative links become permalinks at `at.target`; images point at the raw file.
 * shortcut: links inside raw HTML in the claim are not rewritten; parse the HTML if a claim ever uses them.
 */
export function claimPage(claim: string, views: string, at: ClaimAt): Section[] {
	const slug = slugger();
	const marked = new Marked({
		gfm: true,
		walkTokens(token) {
			if (token.type === 'link') token.href = permalink(token.href, at);
			if (token.type === 'image') token.href = permalink(token.href, at, 'raw');
		},
		renderer: {
			heading({ tokens, depth, text }) {
				return `<h${depth} id="${slug(text)}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
			}
		}
	});
	const render = (body: Token[], links: TokensList['links'], found: Link[] = []) => {
		const list = Object.assign(body, { links }) as TokensList;
		marked.walkTokens(list, (token) => {
			marked.defaults.walkTokens!(token);
			// The link's words without Markdown marks: a codespan's or text's `text` is already plain.
			if (token.type === 'link') {
				const link = token as Tokens.Link;
				found.push({
					text: link.tokens.map((t) => ('text' in t ? t.text : '')).join(''),
					href: link.href
				});
			}
		});
		return marked.parser(list);
	};
	const viewTokens = marked.lexer(views);
	const viewParts = new Map(
		split(viewTokens).flatMap((part) => (part.heading ? [[part.heading.text, part] as const] : []))
	);
	const claimTokens = marked.lexer(claim);
	return split(claimTokens).map(({ heading, body }) => {
		const title = heading?.text ?? null;
		const id = title === null ? null : slug(title);
		const wanted = title === null ? [] : (VIEWS_FOR[title.toLowerCase()] ?? []);
		const links: Link[] = [];
		return {
			title,
			id,
			html: render(body, claimTokens.links, links),
			links,
			views: wanted.flatMap((name) => {
				const part = viewParts.get(name);
				return part ? [{ title: name, html: render(part.body, viewTokens.links) }] : [];
			})
		};
	});
}

/** The claim a ref shows: `docs/iterations/N/CLAIM.md` for tag `iter-N`, else the highest N's. */
export function claimPath(claims: string[], ref: string): string | undefined {
	const n = (path: string) => Number(/^docs\/iterations\/(\d+)\/CLAIM\.md$/.exec(path)?.[1] ?? -1);
	const tag = /^iter-(\d+)$/.exec(ref)?.[1];
	if (tag !== undefined) return claims.find((path) => n(path) === Number(tag));
	return claims.filter((path) => n(path) >= 0).sort((a, b) => n(b) - n(a))[0];
}

/** The switcher's entries from the Pages directories: staging, then `iter-N` from 4 on, newest first (grilling Q23). */
export function versions(dirs: string[]): { dir: string; label: string }[] {
	const iters = dirs
		.map((dir) => Number(/^iter-(\d+)$/.exec(dir)?.[1] ?? -1))
		.filter((n) => n >= 4)
		.sort((a, b) => b - a)
		.map((n) => ({ dir: `iter-${n}`, label: `Iteration ${n}` }));
	return [...(dirs.includes('staging') ? [{ dir: 'staging', label: 'Staging' }] : []), ...iters];
}

/** The Pages root above this version's base path (`/repo/iter-N` to `/repo`): where versions.json and the other versions live. */
export function siteRoot(base: string): string {
	return base.slice(0, Math.max(0, base.lastIndexOf('/')));
}
