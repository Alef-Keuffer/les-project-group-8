import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { documentRoute } from '#lib/document.ts';
import { root } from '#lib/env.ts';
import { lineClaim } from '#lib/line.server.ts';
import { adrIndex } from '#lib/vision.server.ts';
import { mvpOutcomes, visionBoard } from '#lib/vision.ts';

export function load() {
	const claim = lineClaim('vision');
	const { repo, target, section } = claim;
	// The documents the claim's Product Vision section links, read at the tag like their own pages.
	const blob = new RegExp(`^https://github\\.com/${repo}/blob/[^/]+/([^?#]+\\.md)(?:[?#]|$)`);
	const linked = (section?.links ?? [])
		.map((link) => blob.exec(link.href)?.[1])
		.filter((p): p is string => !!p && existsSync(join(root, p)));
	const read = (name: RegExp) => {
		const path = linked.find((p) => name.test(p));
		return path
			? {
					path,
					route: documentRoute(path),
					at: { repo, target, path },
					text: readFileSync(join(root, path), 'utf8')
				}
			: null;
	};
	const vision = read(/vision\.md$/);
	const mvp = read(/mvp\.md$/);
	return {
		...claim,
		vision: vision && {
			path: vision.path,
			route: vision.route,
			...visionBoard(vision.text, vision.at)
		},
		mvp: mvp && { path: mvp.path, route: mvp.route, outcomes: mvpOutcomes(mvp.text, mvp.at) },
		adrs: adrIndex().map((a) => ({ ...a, route: documentRoute(a.path) }))
	};
}
