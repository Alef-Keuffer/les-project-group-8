import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { claimPage, claimPath } from '#lib/claim.ts';
import { ref, repo, root, target, viewsDir } from '#lib/env.ts';
import { gallery } from '#lib/gallery.ts';
import { glance } from '#lib/glance.ts';
import { environments, JOURNEY } from '#lib/hero.ts';
import { ledger } from '#lib/lines.ts';
import { view } from '#lib/views.ts';

export function load() {
	const claims = readdirSync(join(root, 'docs/iterations')).map(
		(n) => `docs/iterations/${n}/CLAIM.md`
	);
	const path = claimPath(
		claims.filter((p) => existsSync(join(root, p))),
		ref
	);
	const viewsFile = viewsDir && join(viewsDir, 'views.md');
	const views = viewsFile && existsSync(viewsFile) ? readFileSync(viewsFile, 'utf8') : '';
	// Views other generators wrote next to views.md, when they ran (backlog.md needs PROJECT_TOKEN).
	const extra = ['increment.md', 'backlog.md'].filter(
		(name) => viewsDir && existsSync(join(viewsDir, name))
	);
	const claim = path ? readFileSync(join(root, path), 'utf8') : '';
	const sections = path ? claimPage(claim, views, { repo, target, path }) : [];
	const { rows, unmatched } = ledger(sections);
	// The claim's iteration's AI session entries (docs/ai-log.md), for the AI critique row.
	const logDir = path && join(root, dirname(path), 'ai-log');
	const facts = {
		report: view('traceability.json'),
		aiLog: logDir && existsSync(logDir) ? readdirSync(logDir).filter((n) => n.endsWith('.md')) : []
	};
	const journey =
		gallery(facts.report?.stories ?? [], view('increment.json')?.gifs ?? null, repo).find(
			(story) => story.id === JOURNEY
		) ?? null;
	return {
		// The first screen (#641): the badge's own data, the claim's environments, the journey's recording.
		hero: { progress: facts.report?.progress, environments: environments(claim), journey },
		extra,
		target,
		repo,
		path,
		iteration: path ? /iterations\/(\d+)\//.exec(path)![1] : null,
		rows: rows.map((row) => ({ ...row, glance: glance(row.line, row.section, facts) })),
		unmatched
	};
}
