import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './env.ts';
import { workflow } from './pipeline.ts';

/** Every workflow in .github/workflows/ at the build's checkout, by file name. */
export function workflows() {
	const dir = join(root, '.github/workflows');
	return readdirSync(dir)
		.filter((n) => /\.ya?ml$/.test(n))
		.sort()
		.map((n) => workflow(`.github/workflows/${n}`, readFileSync(join(dir, n), 'utf8')));
}

/** render.yaml, the Render Blueprint that deploys the backend, or '' when the checkout has none. */
export function renderBlueprint() {
	const file = join(root, 'render.yaml');
	return existsSync(file) ? readFileSync(file, 'utf8') : '';
}
