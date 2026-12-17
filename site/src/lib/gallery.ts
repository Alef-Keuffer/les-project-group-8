/** A story from the generated `traceability.json`: its id, title and derived status. */
export type Story = { id: string; title: string | null; status: string | null };

/** The `screenshots` commit the story gallery is read at, and the story ids with a GIF there. */
export type Gifs = { sha: string; ids: string[] };

/** Every story, in id order, with its GIF from the gallery or null; a GIF without a known story still shows. */
export function gallery(
	stories: Story[],
	gifs: Gifs | null,
	repo: string
): (Story & { gif: string | null })[] {
	const ids = new Set(gifs?.ids ?? []);
	const known = new Set(stories.map((s) => s.id));
	const extra = [...ids]
		.filter((id) => !known.has(id))
		.map((id) => ({ id, title: null, status: null }));
	const number = (id: string) => Number(/\d+/.exec(id)?.[0] ?? 0);
	return [...stories, ...extra]
		.sort((a, b) => number(a.id) - number(b.id))
		.map((story) => ({
			...story,
			gif:
				gifs && ids.has(story.id)
					? `https://github.com/${repo}/raw/${gifs.sha}/stories/${story.id}.gif`
					: null
		}));
}

/** The gallery the Stories workflow publishes on the `screenshots` branch, or null when GitHub cannot be read. */
export async function fetchGifs(repo: string, token?: string): Promise<Gifs | null> {
	const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
	if (token) headers.Authorization = `Bearer ${token}`;
	try {
		const api = `https://api.github.com/repos/${repo}`;
		const commit = await fetch(`${api}/commits/screenshots`, { headers });
		if (!commit.ok) throw new Error(`${commit.status} reading the screenshots branch`);
		const { sha } = await commit.json();
		const list = await fetch(`${api}/contents/stories?ref=${sha}`, { headers });
		if (!list.ok) throw new Error(`${list.status} listing stories/`);
		const names: { name: string }[] = await list.json();
		return {
			sha,
			ids: names.filter((e) => e.name.endsWith('.gif')).map((e) => e.name.slice(0, -4))
		};
	} catch (error) {
		console.warn(`Could not read the story gallery, so no GIFs: ${error}`);
		return null;
	}
}
