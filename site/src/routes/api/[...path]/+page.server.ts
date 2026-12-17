import { error } from '@sveltejs/kit';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { claimPath } from '#lib/claim.ts';
import { apiReference, claimApis } from '#lib/openapi.ts';
import { ref, repo, root, target } from '#lib/env.ts';

/** Every OpenAPI file this ref's claim links that exists in the checkout (the tag, or the staging commit). */
function apis(): string[] {
	const claims = readdirSync(join(root, 'docs/iterations'))
		.map((n) => `docs/iterations/${n}/CLAIM.md`)
		.filter((p) => existsSync(join(root, p)));
	const path = claimPath(claims, ref);
	if (!path) return [];
	return claimApis(readFileSync(join(root, path), 'utf8'), { repo, target, path }).filter((p) =>
		existsSync(join(root, p))
	);
}

// Prerender needs each page listed: one per OpenAPI file the claim links (ADR 0017).
export function entries() {
	return apis().map((path) => ({ path: path.replace(/\.ya?ml$/, '') }));
}

export function load({ params }) {
	// With trailingSlash "always" the rest parameter keeps the slash.
	const base = params.path.replace(/\/$/, '');
	const path = apis().find((p) => p.replace(/\.ya?ml$/, '') === base);
	if (!path) error(404, `${base} is not an OpenAPI file the claim links`);
	return {
		path,
		ref,
		source: `https://github.com/${repo}/blob/${target}/${path}`,
		api: apiReference(readFileSync(join(root, path), 'utf8'))
	};
}
