import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { frozenProgress, headline, withOutcome } from './burnup.ts';

// The tags' own documents, read from git: CI fetches the iteration tags (publish.yml, site-ci.yml).
const atTag = (n: number) => {
	const doc = `iter-${n}:docs/iterations/${n}/i0${n}.d003-user-stories.md`;
	try {
		return execFileSync('git', ['show', doc], { encoding: 'utf8', stdio: 'pipe' });
	} catch (error) {
		throw new Error(`cannot read ${doc}; run \`git fetch --tags\` first`, { cause: error });
	}
};

const storiesDir = join(import.meta.dirname, '../../../docs/stories');
const today = withOutcome(
	readdirSync(storiesDir)
		.filter((f) => /^US\d+\.md$/.test(f))
		.map((f) => readFileSync(join(storiesDir, f), 'utf8'))
);

describe('withOutcome', () => {
	it("reads the ids of today's story files that have an outcome", () => {
		expect(today.has('US1')).toBe(true);
		expect(today.has('US4')).toBe(false); // no outcome in docs/stories/US4.md
		expect(
			withOutcome(['---\nid: US7\noutcome: O2\n---\n', '---\nid: US8\nepic: E1\n---\n'])
		).toEqual(new Set(['US7']));
	});
});

describe('frozenProgress', () => {
	it("counts each frozen tag's status headings: Done of the stories with an outcome, not Obsolete or Later", () => {
		// Counted by hand from each tag's `### USn: title — Status` headings.
		expect(frozenProgress(atTag(1), today)).toEqual({ done: 15, total: 17 });
		expect(frozenProgress(atTag(2), today)).toEqual({ done: 24, total: 25 });
		expect(frozenProgress(atTag(3), today)).toEqual({ done: 29, total: 29 });
	});

	it('skips a document without status headings, like iter-0', () => {
		expect(frozenProgress(atTag(0), today)).toBeNull();
	});

	it("leaves out a story without an outcome in today's story file", () => {
		const doc =
			'### US2: Create a pool — Done\n### US14: Old idea — Done\n### US9: See a status — Next';
		expect(frozenProgress(doc, new Set(['US2', 'US9']))).toEqual({ done: 1, total: 2 });
	});

	it('reads either dash and a suffix after the status', () => {
		const doc = [
			'### US2: Create a two-option pool - Done',
			'### US6: Set a deadline — Done (Iteration 0)',
			'### US4: Enter as the guest — Obsolete',
			'### US9: See a status — Next',
			'### US30: Rename — Later',
			'### US7: Share — In progress'
		].join('\n');
		const all = new Set(['US2', 'US6', 'US4', 'US9', 'US30', 'US7']);
		expect(frozenProgress(doc, all)).toEqual({ done: 2, total: 4 });
	});
});

describe('headline', () => {
	it('is written in stories, never a bare percentage', () => {
		expect(headline({ available: true, overall: { done: 31, total: 40, unknown: 0 } })).toBe(
			'31 of 40 stories'
		);
	});

	it('gives no figure while a story in scope is Unknown', () => {
		expect(headline({ available: false, overall: { done: 3, total: 40, unknown: 2 } })).toBe(
			'not available, 2 stories Unknown'
		);
		expect(headline(undefined)).toBe('not available');
	});
});
