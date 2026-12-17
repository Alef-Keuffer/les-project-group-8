import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { frozenProgress, withOutcome } from './burnup.ts';
import { repo, root } from './env.ts';

/** `git` in the checkout; '' when it fails, such as a tag this checkout has not fetched. */
function git(...args: string[]): string {
	try {
		return execFileSync('git', ['-C', root, ...args], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		});
	} catch {
		return '';
	}
}

/**
 * The burn-up's points for iterations 0–3 (Burnup.svelte), each linking its tag's claim. They are points only,
 * from each tag's frozen user-stories document (grilling Q23), scoped by today's story files' `outcome` like Q25;
 * a tag whose document has no status headings, like iter-0, is skipped.
 */
export function frozenPoints() {
	const stories = join(root, 'docs/stories');
	const outcomes = withOutcome(
		readdirSync(stories)
			.filter((f) => /^US\d+\.md$/.test(f))
			.map((f) => readFileSync(join(stories, f), 'utf8'))
	);
	return git('tag', '--list', 'iter-*')
		.split('\n')
		.map((tag) => Number(/^iter-(\d+)$/.exec(tag)?.[1] ?? -1))
		.filter((n) => n >= 0 && n < 4)
		.sort((a, b) => a - b)
		.flatMap((n) => {
			const doc = `docs/iterations/${n}/i${String(n).padStart(2, '0')}.d003-user-stories.md`;
			const progress = frozenProgress(git('show', `iter-${n}:${doc}`), outcomes);
			const claim = `https://github.com/${repo}/blob/iter-${n}/docs/iterations/${n}/CLAIM.md`;
			return progress
				? [
						{
							label: `iter-${n}`,
							claim,
							progress: { available: true, overall: { ...progress, unknown: 0 } }
						}
					]
				: [];
		});
}
