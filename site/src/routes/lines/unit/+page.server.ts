import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { documentRoute, renderDocument } from '#lib/document.ts';
import { ref, root } from '#lib/env.ts';
import { lineClaim } from '#lib/line.server.ts';
import { testingPath, testingReport } from '#lib/unit.ts';

/** The tag the compare starts from: the one before an `iter-N` build, else the latest tag; null when none is fetched. */
function previousTag(): string | null {
	const n = /^iter-(\d+)$/.exec(ref)?.[1];
	if (n) return Number(n) > 0 ? `iter-${Number(n) - 1}` : null;
	let tags = '';
	try {
		tags = execFileSync('git', ['-C', root, 'tag', '--list', 'iter-*'], { encoding: 'utf8' });
	} catch {
		return null;
	}
	const last = Math.max(
		-1,
		...tags.split('\n').map((t) => Number(/^iter-(\d+)$/.exec(t)?.[1] ?? -1))
	);
	return last < 0 ? null : `iter-${last}`;
}

export function load() {
	const claim = lineClaim('unit');
	const path = claim.section && testingPath(claim.section.links, claim.repo);
	const found = path && existsSync(join(root, path)) ? path : null;
	const report = found ? testingReport(readFileSync(join(root, found), 'utf8')) : null;
	// No chips: their relative links are built for a document's own page, not this one.
	// A link to a heading of the document ("below") goes to the document's page, from this page at lines/unit/.
	const html = (markdown: string | null) =>
		markdown &&
		found &&
		renderDocument(markdown, {
			repo: claim.repo,
			target: claim.target,
			path: found
		}).intro.replaceAll('href="#', `href="../../${documentRoute(found)}#`);
	const from = previousTag();
	return {
		...claim,
		path,
		page: found && documentRoute(found),
		report: report && {
			...report,
			policy: html(report.policy),
			coverage: html(report.coverage)
		},
		compare: from && `https://github.com/${claim.repo}/compare/${from}...${claim.target}`,
		from
	};
}
