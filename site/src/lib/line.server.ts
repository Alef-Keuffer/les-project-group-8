import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { claimPage, claimPath } from './claim.ts';
import { ref, repo, root, target } from './env.ts';
import { LINES, ledger } from './lines.ts';

/**
 * What every line page loads (LinePage.svelte): its line, the claim section that holds its evidence (null when the
 * claim has none) and where the claim lives.
 * shortcut: repeats the claim lookup of routes/+page.server.ts; move the home page onto this when it next changes.
 */
export function lineClaim(key: string) {
	const line = LINES.find((l) => l.key === key);
	if (!line) throw new Error(`No line "${key}" in LINES`);
	const claims = readdirSync(join(root, 'docs/iterations')).map(
		(n) => `docs/iterations/${n}/CLAIM.md`
	);
	const path = claimPath(
		claims.filter((p) => existsSync(join(root, p))),
		ref
	);
	const sections = path
		? claimPage(readFileSync(join(root, path), 'utf8'), '', { repo, target, path })
		: [];
	const section = ledger(sections).rows.find((row) => row.line === line)?.section ?? null;
	return { line, section, repo, target, claim: path ?? null };
}
