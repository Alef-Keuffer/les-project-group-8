import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderDocument } from '#lib/document.ts';
import { aiLogEntries, documents, files } from '#lib/documents.server.ts';
import { root } from '#lib/env.ts';
import { lineClaim } from '#lib/line.server.ts';

export function load() {
	const claim = lineClaim('ai');
	const pages = new Set(documents());
	// The group's disclosure is the `iNN.d010-ai-critique.md` the claim's section links (docs/ai-log.md).
	const critique =
		claim.section?.links
			.map(
				(l) =>
					/^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\/[^/]+\/(.+d010-ai-critique\.md)/.exec(
						l.href
					)?.[1]
			)
			.find((p) => p && pages.has(p)) ?? null;
	const at = { repo: claim.repo, target: claim.target, path: critique ?? '' };
	// Chips link the file at the tag: in-site links are relative to the document's own page, not this one.
	const site = { files: files(), pages: new Set<string>() };
	return {
		...claim,
		critique: critique
			? {
					path: critique,
					doc: renderDocument(readFileSync(join(root, critique), 'utf8'), at, site)
				}
			: null,
		entries: aiLogEntries()
	};
}
