import { error } from '@sveltejs/kit';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderDocument } from '#lib/document.ts';
import { documents, files } from '#lib/documents.server.ts';
import { ref, repo, root, target } from '#lib/env.ts';

// Prerender needs each page listed: one per document the claim links (ADR 0017), per ADR, and per raw AI-log entry.
export function entries() {
	return documents().map((path) => ({ path: path.replace(/\.md$/, '') }));
}

export function load({ params }) {
	// With trailingSlash "always" the rest parameter keeps the slash.
	const path = `${params.path.replace(/\/$/, '')}.md`;
	if (!documents().includes(path)) error(404, `${path} is not a document the claim links`);
	return {
		path,
		ref,
		repo,
		target,
		source: `https://github.com/${repo}/blob/${target}/${path}`,
		doc: renderDocument(
			readFileSync(join(root, path), 'utf8'),
			{ repo, target, path },
			{ files: files(), pages: new Set(documents()) }
		)
	};
}
