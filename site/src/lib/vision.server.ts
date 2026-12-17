import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './env.ts';
import { adr } from './vision.ts';

/** The repo path of every ADR in the checkout, in number order. */
export function adrPaths(): string[] {
	const dir = join(root, 'docs/adr');
	if (!existsSync(dir)) return [];
	return readdirSync(dir)
		.filter((f) => /^\d+-.*\.md$/.test(f))
		.sort()
		.map((f) => `docs/adr/${f}`);
}

/** Every ADR at the tag, read from its file. */
export function adrIndex() {
	return adrPaths().map((path) => adr(path, readFileSync(join(root, path), 'utf8')));
}
