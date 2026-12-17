import type { Section } from './claim.ts';
import type { Line } from './lines.ts';
import type { Story } from './traceability.ts';

/** The small visual of a closed row: a share, a count per day, a few names, or the gap mark. */
export type Visual =
	| { kind: 'meter'; ratio: number }
	| { kind: 'bars'; values: number[] }
	| { kind: 'chips'; items: string[] }
	| { kind: 'gap' };

/** What a closed row shows: one sentence, one figure with its label, one small visual. */
export type Glance = { sentence: string; figure: string; label: string; visual: Visual };

type Count = { done: number; total: number };

/** The build's data the rows read: traceability.json (null when not generated) and the iteration's ai-log file names. */
export type Facts = {
	report: {
		progress?: {
			available: boolean;
			overall: Count & { unknown: number };
			outcomes?: Record<string, Count>;
		};
		stories: Story[];
	} | null;
	aiLog: string[];
};

const DAY = 86_400_000;

/** Entries per day from the first entry's day to the last's; names start `YYYY-MM-DD` (docs/ai-log.md). */
function perDay(names: string[]): number[] {
	const days = names.map((n) => Date.parse(n.slice(0, 10))).filter((d) => !Number.isNaN(d));
	if (!days.length) return [];
	const first = Math.min(...days);
	const values = Array<number>((Math.max(...days) - first) / DAY + 1).fill(0);
	for (const d of days) values[(d - first) / DAY]++;
	return values;
}

/** The line's figure from the build's data, or null when that data is missing or the line has none yet. */
function fromData(line: Line, { report, aiLog }: Facts): Glance | null {
	const progress = report?.progress;
	if (line.key === 'stories' && progress?.available) {
		const { done, total } = progress.overall;
		return {
			sentence: `${done} of ${total} stories in the MVP are Done.`,
			figure: `${done}/${total}`,
			label: 'stories Done',
			visual: { kind: 'meter', ratio: total ? done / total : 0 }
		};
	}
	if (line.key === 'vision' && progress?.outcomes) {
		const outcomes = Object.keys(progress.outcomes);
		return {
			sentence: `The MVP names ${outcomes.length} outcomes.`,
			figure: String(outcomes.length),
			label: 'MVP outcomes',
			visual: { kind: 'chips', items: outcomes }
		};
	}
	if (line.key === 'acceptance' && report) {
		const acs = report.stories
			.filter((s) => s.status === 'Done')
			.flatMap((s) => s.acs.filter((a) => a.live));
		const tested = acs.filter((a) => a.tests.length).length;
		if (!acs.length) return null;
		return {
			sentence: `${tested} of ${acs.length} acceptance criteria of Done stories have an automated test.`,
			figure: `${Math.round((tested / acs.length) * 100)}%`,
			label: 'criteria automated',
			visual: { kind: 'meter', ratio: tested / acs.length }
		};
	}
	if (line.key === 'ai' && aiLog.length)
		return {
			sentence: `${aiLog.length} AI sessions logged in this iteration.`,
			figure: String(aiLog.length),
			label: 'sessions logged',
			visual: { kind: 'bars', values: perDay(aiLog) }
		};
	return null;
}

/** The claim section's first sentence, as plain text. */
function firstSentence(html: string): string {
	const text = html
		.replace(/<[^>]*>/g, ' ')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, '&')
		.replace(/\s+/g, ' ')
		.replace(/\s([.,;:])/g, '$1')
		.trim();
	return /^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
}

/**
 * A closed row of the home page. A line with no claim section is a gap, whatever the data says: evidence counts only
 * when the claim reaches it. Otherwise the figure comes from the build's data, or, for lines without any yet, from the
 * claim section itself.
 */
export function glance(line: Line, section: Section | null, facts: Facts): Glance {
	if (!section)
		return {
			sentence: `The claim has no "${line.claimHeading}" section.`,
			figure: '0',
			label: 'links in the claim',
			visual: { kind: 'gap' }
		};
	return (
		fromData(line, facts) ?? {
			sentence: firstSentence(section.html),
			figure: String(section.links.length),
			label: 'links in the claim',
			visual: { kind: 'chips', items: section.links.slice(0, 3).map((l) => l.text) }
		}
	);
}
