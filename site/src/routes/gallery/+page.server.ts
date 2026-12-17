import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchGifs, gallery, type Story } from '#lib/gallery.ts';
import { repo, viewsDir } from '#lib/env.ts';

export async function load() {
	const json = viewsDir && join(viewsDir, 'traceability.json');
	const stories: Story[] =
		json && existsSync(json)
			? JSON.parse(readFileSync(json, 'utf8')).stories.map((s: Story) => ({
					id: s.id,
					title: s.title,
					status: s.status
				}))
			: [];
	const gifs = await fetchGifs(repo, process.env.GH_TOKEN);
	return {
		repo,
		readme: gifs && `https://github.com/${repo}/blob/${gifs.sha}/stories/README.md`,
		stories: gallery(stories, gifs, repo)
	};
}
