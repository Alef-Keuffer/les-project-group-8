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
	const known = new Set(stories.map((s) => s.id));
	const extra = (gifs?.ids ?? [])
		.filter((id) => !known.has(id))
		.map((id) => ({ id, title: null, status: null }));
	const number = (id: string) => Number(/\d+/.exec(id)?.[0] ?? 0);
	return recordings(
		[...stories, ...extra].sort((a, b) => number(a.id) - number(b.id)),
		gifs,
		repo
	);
}

/** Each story, in the order given, with its recording's GIF and still from the gallery, each null when it has none. */
export function recordings<S extends { id: string }>(
	stories: S[],
	gifs: Gifs | null,
	repo: string
): (S & { gif: string | null; still: string | null })[] {
	const ids = new Set(gifs?.ids ?? []);
	const stills = new Set(gifs?.stills ?? []);
	const url = (id: string, ext: string) =>
		`https://github.com/${repo}/raw/${gifs?.sha}/stories/${id}.${ext}`;
	return stories.map((story) => ({
		...story,
		gif: ids.has(story.id) ? url(story.id, 'gif') : null,
		still: ids.has(story.id) && stills.has(story.id) ? url(story.id, 'png') : null
	}));
}
