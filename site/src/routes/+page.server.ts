import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { claimPage, claimPath } from '#lib/claim.ts';

// Set by the publish workflow; the defaults build a preview of this checkout.
const root = resolve(process.env.SITE_REPO_ROOT ?? '..');
const ref = process.env.SITE_REF ?? 'staging';
const target = process.env.SITE_TARGET ?? ref; // the tag, or on staging the commit
const repo = process.env.SITE_REPO ?? 'MESW-LES-2627/les-project-group-8';
const viewsDir = process.env.SITE_VIEWS; // the directory scripts/publish_views.py wrote

export function load() {
	const claims = readdirSync(join(root, 'docs/iterations')).map(
		(n) => `docs/iterations/${n}/CLAIM.md`
	);
	const path = claimPath(
		claims.filter((p) => existsSync(join(root, p))),
		ref
	);
	const viewsFile = viewsDir && join(viewsDir, 'views.md');
	const views = viewsFile && existsSync(viewsFile) ? readFileSync(viewsFile, 'utf8') : '';
	return {
		ref,
		target,
		repo,
		path,
		sections: path
			? claimPage(readFileSync(join(root, path), 'utf8'), views, { repo, target, path })
			: []
	};
}
