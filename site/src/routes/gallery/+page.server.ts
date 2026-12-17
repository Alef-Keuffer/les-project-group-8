import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gallery, type Gifs, type Story } from '#lib/gallery.ts';
import { repo, viewsDir } from '#lib/env.ts';

/** JSON at viewsDir/name, or null when that view was not generated. */
function view(name: string) {
	const file = viewsDir && join(viewsDir, name);
	return file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

export function load() {
	const stories: Story[] = (view('traceability.json')?.stories ?? []).map((s: Story) => ({
		id: s.id,
		title: s.title,
		status: s.status
	}));
	// scripts/product_increment.py --github read the screenshots branch; without it, no GIFs.
	const gifs: Gifs | null = view('increment.json')?.gifs ?? null;
	return {
		repo,
		readme: gifs && `https://github.com/${repo}/blob/${gifs.sha}/stories/README.md`,
		stories: gallery(stories, gifs, repo)
	};
}
