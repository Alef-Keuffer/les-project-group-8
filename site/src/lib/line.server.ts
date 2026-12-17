import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { claimPage, claimPath } from './claim.ts';
import { ref, repo, root, target } from './env.ts';
import { LINES, ledger } from './lines.ts';

/** The iteration folders under `docs/iterations`, by number, oldest first. */
export function iterations(): number[] {
	return readdirSync(join(root, 'docs/iterations'))
		.filter((n) => /^\d+$/.test(n))
		.map(Number)
		.sort((a, b) => a - b);
}

/** The claim this ref shows (claim.ts `claimPath`), or undefined when the checkout has none. */
export function claimFile(): string | undefined {
	const claims = readdirSync(join(root, 'docs/iterations'))
		.map((n) => `docs/iterations/${n}/CLAIM.md`)
		.filter((p) => existsSync(join(root, p)));
	return claimPath(claims, ref);
}

/**
 * What every line page loads (LinePage.svelte): its line, the claim section that holds its evidence (null when the
 * claim has none) and where the claim lives.
 */
export function lineClaim(key: string) {
	const line = LINES.find((l) => l.key === key);
	if (!line) throw new Error(`No line "${key}" in LINES`);
	const path = claimFile();
	const sections = path
		? claimPage(readFileSync(join(root, path), 'utf8'), '', { repo, target, path })
		: [];
	const section = ledger(sections).rows.find((row) => row.line === line)?.section ?? null;
	return { line, section, repo, target, claim: path ?? null };
}
