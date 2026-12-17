import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { frozenProgress, headline } from './burnup.ts';

// The tags' own documents, read from git: CI fetches the iteration tags (publish.yml, site-ci.yml).
const atTag = (n: number) =>
	execFileSync('git', ['show', `iter-${n}:docs/iterations/${n}/i0${n}.d003-user-stories.md`], {
		encoding: 'utf8'
	});

describe('frozenProgress', () => {
	it("counts each frozen tag's status headings: Done of the stories not Obsolete or Later", () => {
		// Counted by hand from each tag's `### USn: title — Status` headings.
		expect(frozenProgress(atTag(1))).toEqual({ done: 15, total: 17 });
		expect(frozenProgress(atTag(2))).toEqual({ done: 24, total: 25 });
		expect(frozenProgress(atTag(3))).toEqual({ done: 29, total: 29 });
	});

	it('skips a document without status headings, like iter-0', () => {
		expect(frozenProgress(atTag(0))).toBeNull();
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
		expect(frozenProgress(doc)).toEqual({ done: 2, total: 4 });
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
