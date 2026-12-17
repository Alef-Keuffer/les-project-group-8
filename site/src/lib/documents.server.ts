import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { aiLog, type Entry } from './ailog.ts';
import { claimPath } from './claim.ts';
import { claimDocuments } from './document.ts';
import { ref, repo, root, target } from './env.ts';
import { adrPaths } from './vision.server.ts';

/** The claim this ref shows, or undefined when the checkout has none. */
function claim(): string | undefined {
	const claims = readdirSync(join(root, 'docs/iterations'))
		.map((n) => `docs/iterations/${n}/CLAIM.md`)
		.filter((p) => existsSync(join(root, p)));
	return claimPath(claims, ref);
}

/** The raw AI-log entries of the claim's iteration (docs/ai-log.md), oldest first. */
export function aiLogEntries(): Entry[] {
	const path = claim();
	const dir = path && `${dirname(path)}/ai-log`;
	if (!dir || !existsSync(join(root, dir))) return [];
	return aiLog(
		dir,
		readdirSync(join(root, dir)).map((name) => ({
			name,
			markdown: readFileSync(join(root, dir, name), 'utf8')
		}))
	);
}

/**
 * Every Markdown file with a page in the site: those this ref's claim links, every ADR, which the Product Vision
 * page's index links (#651), and the raw AI-log entries of the claim's iteration, which the claim links as one folder.
 * Only files that exist in the checkout (the tag, or the staging commit).
 */
export function documents(): string[] {
	const path = claim();
	const linked = path
		? claimDocuments(readFileSync(join(root, path), 'utf8'), { repo, target, path })
		: [];
	return [
		...new Set([
			...[...linked, ...adrPaths()].filter((p) => existsSync(join(root, p))),
			...aiLogEntries().map((e) => e.path)
		])
	];
}

/** The repo's files in the checkout, which chips link to (#645). */
export function files(): Set<string> {
	return new Set(
		execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
			.split('\0')
			.filter(Boolean)
	);
}
