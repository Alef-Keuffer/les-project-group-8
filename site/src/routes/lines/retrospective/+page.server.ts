import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { iterations, lineClaim } from '#lib/line.server.ts';
import { nextAction, retroChain } from '#lib/retro.ts';
import { repo, root, target } from '#lib/env.ts';

export function load() {
	const retros = iterations()
		.map((iteration) => ({
			iteration,
			path: `docs/iterations/${iteration}/i${String(iteration).padStart(2, '0')}.d009-retrospective.md`
		}))
		.filter((r) => existsSync(join(root, r.path)))
		.map((r) => ({ ...r, text: readFileSync(join(root, r.path), 'utf8') }));
	return {
		...lineClaim('retrospective'),
		actions: retroChain(retros, { repo, target }),
		next: nextAction(retros, { repo, target }),
		latest: retros.at(-1)?.iteration ?? null
	};
}
