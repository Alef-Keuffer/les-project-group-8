import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lineClaim } from '#lib/line.server.ts';
import { nextAction, retroChain } from '#lib/retro.ts';
import { repo, root, target } from '#lib/env.ts';

export function load() {
	const retros = readdirSync(join(root, 'docs/iterations'))
		.filter((n) => /^\d+$/.test(n))
		.map((n) => ({
			iteration: Number(n),
			path: `docs/iterations/${n}/i${n.padStart(2, '0')}.d009-retrospective.md`
		}))
		.filter((r) => existsSync(join(root, r.path)))
		.sort((a, b) => a.iteration - b.iteration)
		.map((r) => ({ ...r, text: readFileSync(join(root, r.path), 'utf8') }));
	return {
		...lineClaim('retrospective'),
		actions: retroChain(retros, { repo, target }),
		next: nextAction(retros, { repo, target }),
		latest: retros.at(-1)?.iteration ?? null
	};
}
