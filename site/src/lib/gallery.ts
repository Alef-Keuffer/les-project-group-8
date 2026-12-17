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
