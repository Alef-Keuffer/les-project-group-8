import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { claimPage } from '#lib/claim.ts';
import { repo, root, target, viewsDir } from '#lib/env.ts';
import { gallery } from '#lib/gallery.ts';
import { glance } from '#lib/glance.ts';
import { environments, JOURNEY } from '#lib/hero.ts';
import { claimFile } from '#lib/line.server.ts';
import { ledger, lookFor } from '#lib/lines.ts';
import { view } from '#lib/views.ts';

export function load() {
	const path = claimFile();
	const viewsFile = viewsDir && join(viewsDir, 'views.md');
	const views = viewsFile && existsSync(viewsFile) ? readFileSync(viewsFile, 'utf8') : '';
	// Views other generators wrote next to views.md, when they ran (backlog.md needs PROJECT_TOKEN).
	const extra = ['increment.md', 'backlog.md'].filter(
		(name) => viewsDir && existsSync(join(viewsDir, name))
	);
	const claim = path ? readFileSync(join(root, path), 'utf8') : '';
	const sections = path ? claimPage(claim, views, { repo, target, path }) : [];
	const { rows, unmatched } = ledger(sections);
	// What the staff check on each line (docs/evaluation.md), shown when a row opens; none at a tag without the file.
	const evaluation = join(root, 'docs/evaluation.md');
	const checks = lookFor(existsSync(evaluation) ? readFileSync(evaluation, 'utf8') : '');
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
		rows: rows.map((row) => ({
			...row,
			glance: glance(row.line, row.section, facts),
			lookFor: (row.line.n !== null && checks.get(row.line.n)) || null
		})),
		unmatched
	};
}
