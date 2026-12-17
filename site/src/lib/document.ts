import hljs from 'highlight.js';
import { Marked, type Token, type TokensList } from 'marked';
import { permalink, slugger, split, type ClaimAt } from './claim.ts';

/**
 * The document renderer: one Markdown file of the repo, read at the tag, into a site page (ADR 0017). The single
 * Markdown-to-page pipeline: house components (#645) plug into `markedFor` as extensions.
 */
export type Document = {
	/** The `#` title, or the file name when there is none. */
	title: string;
	/** The `## Summary` section (docs/writing.md#deliverables-the-executive-summary), or null: a gap. */
	summary: string | null;
	/** Anything between the title and the first `##` heading; a deliverable has none. */
	intro: string;
	/** Every other `##` section, in order, with GitHub's heading anchor. */
	sections: { title: string; id: string; html: string }[];
};

const escapeHtml = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function markedFor(at: ClaimAt, slug: (text: string) => string) {
	return new Marked({
		gfm: true,
		walkTokens(token) {
			if (token.type === 'link') token.href = permalink(token.href, at);
			if (token.type === 'image') token.href = permalink(token.href, at, 'raw');
		},
		renderer: {
			heading({ tokens, depth, text }) {
				return `<h${depth} id="${slug(text)}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
			},
			code({ text, lang }) {
				const language = lang?.split(/\s/)[0];
				const html =
					language && hljs.getLanguage(language)
						? hljs.highlight(text, { language }).value
						: escapeHtml(text);
				return `<pre><code class="hljs${language ? ` language-${escapeHtml(language)}` : ''}">${html}</code></pre>\n`;
			}
		}
	});
}

/** The page for the Markdown file at `at.path`: relative links become permalinks at `at.target`, code is highlighted. */
export function renderDocument(markdown: string, at: ClaimAt): Document {
	const slug = slugger();
	const marked = markedFor(at, slug);
	const tokens = marked.lexer(markdown);
	const render = (body: Token[]) => {
		const list = Object.assign(body, { links: tokens.links }) as TokensList;
		marked.walkTokens(list, marked.defaults.walkTokens!);
		return marked.parser(list);
	};
	const [head, ...parts] = split(tokens);
	const titleAt = head.body.findIndex((t) => t.type === 'heading' && t.depth === 1);
	const title =
		titleAt < 0
			? at.path.split('/').pop()!
			: (head.body.splice(titleAt, 1)[0] as { text: string }).text;
	const intro = render(head.body);
	const sections = parts.map(({ heading, body }) => {
		const id = slug(heading!.text);
		return { title: heading!.text, id, html: render(body) };
	});
	const hasSummary = sections[0]?.title === 'Summary';
	return {
		title,
		summary: hasSummary ? sections[0].html : null,
		intro,
		sections: hasSummary ? sections.slice(1) : sections
	};
}

/** The repo path of every Markdown file the claim links, relative or as a `blob` permalink at any ref, in order. */
export function claimDocuments(claim: string, at: ClaimAt): string[] {
	const blob = new RegExp(`^https://github\\.com/${at.repo}/blob/[^/]+/([^?#]+\\.md)(?:[?#]|$)`);
	const paths = new Set<string>();
	const marked = new Marked({ gfm: true });
	marked.walkTokens(marked.lexer(claim), (token) => {
		const path = token.type === 'link' && blob.exec(permalink(token.href, at))?.[1];
		if (path) paths.add(decodeURIComponent(path));
	});
	return [...paths];
}

/** The document's page, relative to the site root: `docs/` and its repo path without `.md`. */
export function documentRoute(path: string): string {
	return `docs/${path.replace(/\.md$/, '')}/`;
}
