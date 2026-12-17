import { describe, expect, it } from 'vitest';
import { gallery, recordings } from './gallery.ts';

const repo = 'MESW-LES-2627/les-project-group-8';
const raw = (file: string) => `https://github.com/${repo}/raw/abc/stories/${file}`;

describe('gallery', () => {
	const stories = [
		{ id: 'US2', title: 'Create a two-option pool', status: 'Done' },
		{ id: 'US10', title: 'Pick an outcome', status: 'In progress' },
		{ id: 'US4', title: 'Unrecorded', status: 'Not started' }
	];

	it("gives every story its GIF and still at the gallery's commit, and lists a story without one", () => {
		expect(
			gallery(stories, { sha: 'abc', ids: ['US10', 'US2'], stills: ['US10', 'US2'] }, repo)
		).toEqual([
			{ ...stories[0], gif: raw('US2.gif'), still: raw('US2.png') },
			{ ...stories[2], gif: null, still: null },
			{ ...stories[1], gif: raw('US10.gif'), still: raw('US10.png') }
		]);
	});

	it('gives no still to a recording the gallery has only as a GIF', () => {
		// A gallery from before stills (stories.yml wrote only GIFs) has no `stills`.
		expect(gallery(stories.slice(0, 1), { sha: 'abc', ids: ['US2'] }, repo)).toEqual([
			{ ...stories[0], gif: raw('US2.gif'), still: null }
		]);
	});

	it('keeps a GIF whose story the generated JSON does not list', () => {
		expect(gallery([], { sha: 'abc', ids: ['US1'], stills: ['US1'] }, repo)).toEqual([
			{ id: 'US1', title: null, status: null, gif: raw('US1.gif'), still: raw('US1.png') }
		]);
	});

	it('lists the stories without GIFs when the gallery cannot be read', () => {
		expect(gallery(stories.slice(0, 1), null, repo)).toEqual([
			{ ...stories[0], gif: null, still: null }
		]);
	});
});

describe('recordings', () => {
	it("gives each delivered story, in the increment's order, its recording, and adds none", () => {
		const delivered = [
			{ id: 'US46', debt: [{ number: 601, title: 'Locking races' }] },
			{ id: 'US58', debt: [] }
		];
		expect(
			recordings(delivered, { sha: 'abc', ids: ['US1', 'US46'], stills: ['US46'] }, repo)
		).toEqual([
			{ ...delivered[0], gif: raw('US46.gif'), still: raw('US46.png') },
			{ ...delivered[1], gif: null, still: null }
		]);
	});
});
