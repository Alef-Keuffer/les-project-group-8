import { describe, expect, it } from 'vitest';
import { gallery } from './gallery.ts';

const repo = 'MESW-LES-2627/les-project-group-8';

describe('gallery', () => {
	const stories = [
		{ id: 'US2', title: 'Create a two-option pool', status: 'Done' },
		{ id: 'US10', title: 'Pick an outcome', status: 'In progress' },
		{ id: 'US4', title: 'Unrecorded', status: 'Not started' }
	];

	it("gives every story its GIF at the gallery's commit, and lists a story without one", () => {
		expect(gallery(stories, { sha: 'abc', ids: ['US10', 'US2'] }, repo)).toEqual([
			{ ...stories[0], gif: `https://github.com/${repo}/raw/abc/stories/US2.gif` },
			{ ...stories[2], gif: null },
			{ ...stories[1], gif: `https://github.com/${repo}/raw/abc/stories/US10.gif` }
		]);
	});

	it('keeps a GIF whose story the generated JSON does not list', () => {
		expect(gallery([], { sha: 'abc', ids: ['US1'] }, repo)).toEqual([
			{
				id: 'US1',
				title: null,
				status: null,
				gif: `https://github.com/${repo}/raw/abc/stories/US1.gif`
			}
		]);
	});

	it('lists the stories without GIFs when the gallery cannot be read', () => {
		expect(gallery(stories.slice(0, 1), null, repo)).toEqual([{ ...stories[0], gif: null }]);
	});
});
