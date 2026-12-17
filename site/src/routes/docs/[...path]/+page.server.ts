import { error } from '@sveltejs/kit';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { claimPath } from '#lib/claim.ts';
import { claimDocuments, renderDocument } from '#lib/document.ts';
import { ref, repo, root, target } from '#lib/env.ts';
import { adrPaths } from '#lib/vision.server.ts';

/**
 * Every Markdown file this ref's claim links that exists in the checkout (the tag, or the staging commit), and every
 * ADR, which the Product Vision page's index links (#651).
 */
function documents(): string[] {
	const claims = readdirSync(join(root, 'docs/iterations'))
		.map((n) => `docs/iterations/${n}/CLAIM.md`)
		.filter((p) => existsSync(join(root, p)));
	const path = claimPath(claims, ref);
	const linked = path
		? claimDocuments(readFileSync(join(root, path), 'utf8'), { repo, target, path })
		: [];
	return [...new Set([...linked, ...adrPaths()])].filter((p) => existsSync(join(root, p)));
}

// Prerender needs each page listed: one per document the claim links (ADR 0017).
export function entries() {
	return documents().map((path) => ({ path: path.replace(/\.md$/, '') }));
}

/** The repo's files in the checkout, which chips link to (#645). */
function files(): Set<string> {
	return new Set(
		execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
			.split('\0')
			.filter(Boolean)
	);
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
