import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repo, target, viewsDir } from '#lib/env.ts';
import type { Report } from '#lib/traceability.ts';

export function load() {
	const file = viewsDir && join(viewsDir, 'traceability.json');
	const report: Report | null =
		file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
	return { repo, target, report };
}
