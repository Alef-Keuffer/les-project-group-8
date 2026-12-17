import hljs from 'highlight.js';
import { Marked, type Token, type Tokens, type TokensList } from 'marked';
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

/** What the site holds: the repo's files at the tag, and those with a page here. Chips link to the page, else the file. */
export type Site = { files: ReadonlySet<string>; pages: ReadonlySet<string> };

// A story id, an issue or PR number, a retrospective item or an ADR reference, never inside a word.
const REF = /^(?:US(\d+)|#(\d+)|I(\d+)-DD\d+|ADR[ -]?(\d{1,4}))(?![\w-])/;
const REF_START = /(?<![\w&#/-])(?:US\d|#\d|I\d+-DD\d|ADR[ -]?\d)/;

const TEST_ID = /\btest_|::|\.spec\.ts\b/;
const SEPARATOR = /^[\s,;]*(?:and\s*)?$/;
/** "Longer than a few": a list of more test ids than this collapses to its count. */
const FEW_TESTS = 3;

/** The number of test ids when the inline tokens are only a list of them, else 0. */
function testIds(tokens: Token[]): number {
	let count = 0;
	for (const t of tokens) {
		if (t.type === 'codespan' && TEST_ID.test(t.text)) count++;
		else if (t.type !== 'text' || !SEPARATOR.test(t.text)) return 0;
	}
	return count;
}

const ADMONITION = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*\n?/;

const escapeHtml = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function markedFor(at: ClaimAt, slug: (text: string) => string, site: Site) {
	const up = '../'.repeat(documentRoute(at.path).split('/').length - 1);
	/** The page of a repo file in the site, else the file at the tag, else null. */
	const hrefOf = (path: string, hash = '') =>
		site.pages.has(path)
			? `${up}${documentRoute(path)}${hash}`
			: site.files.has(path)
				? `https://github.com/${at.repo}/blob/${at.target}/${path}${hash}`
				: null;
	const chip = (href: string | null, html: string) =>
		href
			? `<a class="chip" href="${escapeHtml(href)}">${html}</a>`
			: `<span class="chip">${html}</span>`;
	const inLink = new WeakSet<Token>();
	const blob = `https://github.com/${at.repo}/blob/${at.target}/`;
	const isDiagram = (href: string) => new URL(href, 'https://x.invalid/').pathname.endsWith('.svg');
	// A diagram is a button: the page's script opens it full screen to zoom (zoom.ts).
	const zoom = (src: string, alt: string) =>
		`<button type="button" class="zoom" aria-label="Zoom: ${escapeHtml(alt)}"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"></button>`;
	const adr = (n: string) => {
		const prefix = `docs/adr/${n.padStart(4, '0')}-`;
		const path = [...site.files].find((f) => f.startsWith(prefix) && f.endsWith('.md'));
		return path ? hrefOf(path) : null;
	};
	return new Marked({
		gfm: true,
		extensions: [
			{
				name: 'ref',
				level: 'inline',
				start: (src) => src.match(REF_START)?.index,
				tokenizer(src) {
					const match = REF.exec(src);
					if (match && !this.lexer.state.inLink)
						return { type: 'ref', raw: match[0], text: match[0], match: [...match] };
				},
				renderer(token) {
					const [text, story, issue, iteration, record] = token.match as (string | undefined)[];
					const n = Number(iteration);
					const href = story
						? hrefOf(`docs/stories/US${story}.md`)
						: issue
							? `https://github.com/${at.repo}/issues/${issue}`
							: iteration
								? hrefOf(
										`docs/iterations/${n}/i${String(n).padStart(2, '0')}.d009-retrospective.md`,
										'#do-differently'
									)
								: adr(record!);
					return chip(href, escapeHtml(text!));
				}
			},
			{
				name: 'tests',
				level: 'inline',
				childTokens: ['tokens'],
				renderer(token) {
					const ids = this.parser.parseInline(token.tokens!);
					return `<details class="tests"><summary>${token.count} tests</summary>${ids}</details>`;
				}
			}
		],
		walkTokens(token) {
			// Long lists of test ids collapse to their count, in a table cell or as a paragraph of their own.
			const collapse = (tokens: Token[]) => {
				const count = testIds(tokens);
				return count > FEW_TESTS ? [{ type: 'tests', raw: '', count, tokens }] : tokens;
			};
			if (token.type === 'table') {
				const { header, rows } = token as Tokens.Table;
				for (const cell of [...header, ...rows.flat()]) cell.tokens = collapse(cell.tokens);
			}
			if (token.type === 'paragraph' && testIds((token as Tokens.Paragraph).tokens) > FEW_TESTS)
				Object.assign(token, collapse((token as Tokens.Paragraph).tokens)[0]);
			if (token.type === 'link') {
				// A path in a link's text is no chip: a link cannot hold another.
				for (const child of (token as Tokens.Link).tokens)
					if (child.type === 'codespan') inLink.add(child);
				token.href = permalink(token.href, at);
			}
			if (token.type === 'image') token.href = permalink(token.href, at, 'raw');
		},
		renderer: {
			heading({ tokens, depth, text }) {
				return `<h${depth} id="${slug(text)}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
			},
			image({ href, text }) {
				if (isDiagram(href)) return zoom(href, text);
				return false;
			},
			paragraph({ tokens }) {
				// A diagram the paragraph links to (not one it already shows) is shown below it.
				const shown = new Set(tokens.flatMap((t) => (t.type === 'image' ? [t.href] : [])));
				const figures = tokens.flatMap((t) => {
					if (t.type !== 'link' || !t.href.startsWith(blob) || !isDiagram(t.href)) return [];
					const src = t.href.replace(blob, `https://github.com/${at.repo}/raw/${at.target}/`);
					return shown.has(src) ? [] : [`<figure class="diagram">${zoom(src, t.text)}</figure>\n`];
				});
				return `<p>${this.parser.parseInline(tokens)}</p>\n${figures.join('')}`;
			},
			codespan(token) {
				const code = `<code>${escapeHtml(token.text)}</code>`;
				return !inLink.has(token) && site.files.has(token.text)
					? chip(hrefOf(token.text), code)
					: code;
			},
			blockquote({ tokens }) {
				// GitHub's alert syntax: `> [!NOTE]` on the first line names the kind.
				const first = tokens[0]?.type === 'paragraph' ? (tokens[0] as Tokens.Paragraph) : null;
				const kind = first && ADMONITION.exec(first.text)?.[1];
				if (!first || !kind) return `<blockquote>\n${this.parser.parse(tokens)}</blockquote>\n`;
				const text = first.tokens[0] as Tokens.Text;
				text.text = text.text.replace(ADMONITION, '');
				if (!text.text) first.tokens.shift();
				const body = first.tokens.length ? tokens : tokens.slice(1);
				const title = kind[0] + kind.slice(1).toLowerCase();
				return `<aside class="admonition ${kind.toLowerCase()}">\n<p class="admonition-title">${title}</p>\n${this.parser.parse(body)}</aside>\n`;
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

/**
 * The page for the Markdown file at `at.path`: relative links become permalinks at `at.target`, code is highlighted,
 * and references to what `site` holds become chips (#645).
 */
export function renderDocument(
	markdown: string,
	at: ClaimAt,
	site: Site = { files: new Set(), pages: new Set() }
): Document {
	const slug = slugger();
	const marked = markedFor(at, slug, site);
	// Frontmatter (an ADR's `status:`) is metadata, not text: Markdown would read it as a rule and a heading.
	const tokens = marked.lexer(markdown.replace(/^---\n[\s\S]*?\n---\n/, ''));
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
