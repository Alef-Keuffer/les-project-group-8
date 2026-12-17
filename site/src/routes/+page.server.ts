import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { claimPage, claimPath } from '#lib/claim.ts';
import { ref, repo, root, target, viewsDir } from '#lib/env.ts';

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
		target,
		repo,
		path,
		sections: path
			? claimPage(readFileSync(join(root, path), 'utf8'), views, { repo, target, path })
			: []
	};
}
