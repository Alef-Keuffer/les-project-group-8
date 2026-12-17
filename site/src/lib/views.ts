import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { viewsDir } from './env.ts';

/** JSON the publish job wrote to SITE_VIEWS as `name`, or null when that view was not generated. */
export function view(name: string) {
	const file = viewsDir && join(viewsDir, name);
	return file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}
