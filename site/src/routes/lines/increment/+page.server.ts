import { frozenPoints } from '#lib/burnup.server.ts';
import type { Published } from '#lib/burnup.ts';
import { recordings, type Gifs } from '#lib/gallery.ts';
import { lineClaim } from '#lib/line.server.ts';
import { view } from '#lib/views.ts';

/** A row of `increment.json`'s `delivered` (docs/pipeline.md, "Product Increment"). */
type Delivered = {
	id: string;
	title: string;
	issue: string;
	outcome: string | null;
	status: string;
	route: string | null;
	debt: { number: number; title: string }[];
};

export function load() {
	const line = lineClaim('increment');
	const progress: Published | undefined = view('traceability.json')?.progress;
	const increment = view('increment.json');
	const gifs: Gifs | null = increment?.gifs ?? null;
	const delivered: Delivered[] | null = increment?.delivered ?? null;
	return {
		...line,
		progress: progress ?? null,
		frozen: frozenPoints(),
		claimUrl: line.claim && `https://github.com/${line.repo}/blob/${line.target}/${line.claim}`,
		board: (increment?.board ?? null) as { title: string; url: string } | null,
		galleryUrl: (increment?.gallery ?? null) as string | null,
		galleryRead: gifs !== null,
		delivered: delivered && recordings(delivered, gifs, line.repo)
	};
}
