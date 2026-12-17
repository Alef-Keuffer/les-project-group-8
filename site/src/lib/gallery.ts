/** A story from the generated `traceability.json`: its id, title and derived status. */
export type Story = { id: string; title: string | null; status: string | null };

/**
 * The `screenshots` commit the story gallery is read at, the story ids with a GIF there, and those
 * with a still (the recording's last frame); `stills` is missing from galleries made before stills.
 */
export type Gifs = { sha: string; ids: string[]; stills?: string[] };

/** A story with its recording's GIF and still from the gallery, each null when the gallery has none. */
export type Recorded = Story & { gif: string | null; still: string | null };

/** Every story, in id order, with its recording from the gallery; a GIF without a known story still shows. */
export function gallery(stories: Story[], gifs: Gifs | null, repo: string): Recorded[] {
	const ids = new Set(gifs?.ids ?? []);
	const stills = new Set(gifs?.stills ?? []);
	const known = new Set(stories.map((s) => s.id));
	const extra = [...ids]
		.filter((id) => !known.has(id))
		.map((id) => ({ id, title: null, status: null }));
	const number = (id: string) => Number(/\d+/.exec(id)?.[0] ?? 0);
	const url = (id: string, ext: string) =>
		`https://github.com/${repo}/raw/${gifs?.sha}/stories/${id}.${ext}`;
	return [...stories, ...extra]
		.sort((a, b) => number(a.id) - number(b.id))
		.map((story) => ({
			...story,
			gif: ids.has(story.id) ? url(story.id, 'gif') : null,
			still: ids.has(story.id) && stills.has(story.id) ? url(story.id, 'png') : null
		}));
}
