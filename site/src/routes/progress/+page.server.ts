import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { frozenProgress, withOutcome, type Published } from '#lib/burnup.ts';
import { claimPath } from '#lib/claim.ts';
import { ref, repo, root, target, viewsDir } from '#lib/env.ts';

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

export function load() {
	// Iterations 0–3 are points only, from each tag's frozen user-stories document (grilling Q23), scoped by
	// today's story files' `outcome` like Q25; a tag whose document has no status headings, like iter-0, is skipped.
	const stories = join(root, 'docs/stories');
	const outcomes = withOutcome(
		readdirSync(stories)
			.filter((f) => /^US\d+\.md$/.test(f))
			.map((f) => readFileSync(join(stories, f), 'utf8'))
	);
	const frozen = git('tag', '--list', 'iter-*')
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

	const json = viewsDir && join(viewsDir, 'traceability.json');
	const progress: Published | undefined =
		json && existsSync(json) ? JSON.parse(readFileSync(json, 'utf8')).progress : undefined;
	const claims = readdirSync(join(root, 'docs/iterations')).map(
		(n) => `docs/iterations/${n}/CLAIM.md`
	);
	const path = claimPath(
		claims.filter((p) => existsSync(join(root, p))),
		ref
	);
	return {
		repo,
		frozen,
		progress,
		claim: path && `https://github.com/${repo}/blob/${target}/${path}`
	};
}
