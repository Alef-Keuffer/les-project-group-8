import { Marked, type Token, type Tokens } from 'marked';
import { split, type Link } from './claim.ts';

/** One row of a coverage table: percentages as numbers, null where the table has none (a file with no branches). */
export type Row = {
	file: string;
	line: number | null;
	branch: number | null;
	branches: number | null;
};
/** One coverage table of the metrics report, named by the bold word before it ("Backend", "Frontend"). */
export type Suite = { name: string; files: Row[]; total: Row | null };

/**
 * The Unit Tests line's two halves, read from the testing document (docs/testing.md): its `## Testing policy` without
 * the `### Coverage` report, and that report as Markdown and as figures. Missing parts are null or empty: gaps.
 */
export type TestingReport = {
	policy: string | null;
	coverage: string | null;
	suites: Suite[];
	/** The domain services (each `service.py`): how many, their branches, and the share covered, weighted by branches. */
	services: { files: number; branches: number; branch: number } | null;
	/** "Known gaps, each with an open issue: …" in the policy, one per issue. */
	knownGaps: { text: string; issue: number }[];
	/** Files the report shows with no line covered. */
	untested: { suite: string; file: string }[];
};

const plain = (s: string) => s.replace(/[`*]/g, '').trim();
const percent = (s: string) => {
	const m = /(\d+(?:\.\d+)?)%/.exec(s);
	return m ? Number(m[1]) : null;
};

function suites(tokens: Token[]): Suite[] {
	const found: Suite[] = [];
	let name = '';
	for (const token of tokens) {
		if (token.type === 'paragraph') {
			const first = (token as Tokens.Paragraph).tokens[0];
			name = first?.type === 'strong' ? (first as Tokens.Strong).text : '';
		}
		if (token.type !== 'table' || !name) continue;
		const { header, rows } = token as Tokens.Table;
		const col = (label: string) => header.findIndex((h) => plain(h.text) === label);
		const [file, line, branch, branches] = ['File', 'Line %', 'Branch %', 'Branches'].map(col);
		const all = rows.map((cells) => ({
			file: plain(cells[file].text),
			line: line < 0 ? null : percent(cells[line].text),
			branch: branch < 0 ? null : percent(cells[branch].text),
			branches: branches < 0 ? null : Number(plain(cells[branches].text))
		}));
		// The total row is the bold one, last in each table.
		const total = rows.findIndex((cells) => cells[file].text.trim().startsWith('**'));
		found.push({
			name,
			files: all.filter((_, i) => i !== total),
			total: total < 0 ? null : all[total]
		});
		name = '';
	}
	return found;
}

export function testingReport(markdown: string): TestingReport {
	const marked = new Marked({ gfm: true });
	const part = split(marked.lexer(markdown)).find((p) => p.heading?.text === 'Testing policy');
	if (!part)
		return {
			policy: null,
			coverage: null,
			suites: [],
			services: null,
			knownGaps: [],
			untested: []
		};
	const at = part.body.findIndex(
		(t) => t.type === 'heading' && (t as Tokens.Heading).depth === 3 && t.text === 'Coverage'
	);
	const before = at < 0 ? part.body : part.body.slice(0, at);
	const report = at < 0 ? [] : part.body.slice(at + 1);
	const raw = (tokens: Token[]) =>
		tokens
			.map((t) => t.raw)
			.join('')
			.trim();

	const all = suites(report);
	const services = all.flatMap((s) => s.files).filter((r) => r.file.endsWith('service.py'));
	const branches = services.reduce((n, r) => n + (r.branches ?? 0), 0);
	const covered = services.reduce((n, r) => n + ((r.branches ?? 0) * (r.branch ?? 0)) / 100, 0);

	const gapsLine = /Known gaps[^:]*:([^\n]*)/.exec(raw(before))?.[1] ?? '';
	return {
		policy: raw(before) || null,
		coverage: at < 0 ? null : raw(report),
		suites: all,
		services: services.length
			? {
					files: services.length,
					branches,
					branch: branches ? Math.round((covered / branches) * 100) : 100
				}
			: null,
		knownGaps: [...gapsLine.matchAll(/\s*(?:and\s+)?(.+?)\s*\(#(\d+)\)/g)].map((m) => ({
			text: m[1].replace(/^[,;]\s*/, ''),
			issue: Number(m[2])
		})),
		untested: all.flatMap((s) =>
			s.files.filter((r) => r.line === 0).map((r) => ({ suite: s.name, file: r.file }))
		)
	};
}

/** The testing document: the first Markdown file of `repo` the claim's Unit Tests section links, at any ref. */
export function testingPath(links: Link[], repo: string): string | null {
	const blob = new RegExp(`^https://github\\.com/${repo}/blob/[^/]+/([^?#]+\\.md)(?:[?#]|$)`);
	for (const link of links) {
		const path = blob.exec(link.href)?.[1];
		if (path) return decodeURIComponent(path);
	}
	return null;
}
