import { describe, expect, it } from 'vitest';
import { health, type Pull, type Snapshot } from './snapshot.ts';

const pr = (
	number: number,
	merged: string | null,
	author = 'ana',
	approvers: string[] = []
): Pull => ({
	number,
	title: `PR ${number}`,
	url: `https://github.com/o/r/pull/${number}`,
	state: merged ? 'MERGED' : 'OPEN',
	draft: false,
	base: 'staging',
	author,
	approvers,
	created: '2026-12-04T09:00:00Z',
	merged,
	closed: merged
});
const snap = (pulls: Pull[] | null): Snapshot => ({
	version: 1,
	ref: 'iter-4',
	repo: 'o/r',
	base: 'iter-3',
	since: '2026-12-04T10:00:00Z',
	until: '2026-12-07T18:00:00Z',
	taken: '2026-12-07T18:05:00Z',
	errors: pulls ? {} : { pulls: 'HTTP 403' },
	pulls,
	issues: [],
	board: null,
	runs: [],
	compare: null,
	rules: null
});

describe('health', () => {
	it('counts the merged pull requests, those approved by someone else, and their authors', () => {
		const h = health(
			snap([
				pr(1, '2026-12-04T12:00:00Z', 'ana', ['bea']),
				pr(2, '2026-12-06T12:00:00Z', 'bea'),
				pr(3, '2026-12-06T13:00:00Z', 'ana', ['rui']),
				pr(4, null, 'rui')
			])
		)!;
		expect(h.merged.map((p) => p.number)).toEqual([1, 2, 3]);
		expect(h.approved).toBe(2);
		expect(h.authors).toEqual(['ana', 'bea']);
		expect(h.unapproved.map((p) => p.number)).toEqual([2]);
	});

	it('lays the merges out per day over the whole window, empty days included', () => {
		const h = health(snap([pr(1, '2026-12-04T12:00:00Z'), pr(2, '2026-12-06T12:00:00Z')]))!;
		expect(h.days.map((d) => [d.day, d.pulls.length])).toEqual([
			['2026-12-04', 1],
			['2026-12-05', 0],
			['2026-12-06', 1],
			['2026-12-07', 0]
		]);
	});

	it('has nothing to say when the pull requests could not be read', () => {
		expect(health(snap(null))).toBeNull();
	});
});
