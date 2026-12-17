import { describe, expect, it } from 'vitest';
import type { BoardItem } from './snapshot.ts';
import { increment, velocity, type Iteration } from './stories.ts';
import type { Story } from './traceability.ts';

const item = (number: number, title: string, rest: Partial<BoardItem> = {}): BoardItem => ({
	number,
	title,
	url: `https://github.com/o/r/issues/${number}`,
	type: 'Feature',
	state: 'CLOSED',
	status: 'Done',
	estimate: 5,
	assignees: ['ana'],
	...rest
});
const story = (id: string, outcome: string | undefined, live: boolean[]): Story => ({
	id,
	title: id,
	status: 'Done',
	stretch: false,
	frontmatter: { id, outcome },
	acs: live.map((l, i) => ({ id: `${id}.${i}`, superseded: !l, live: l, manual: null, tests: [] }))
});

describe('increment', () => {
	it('lists the board stories with assignee, estimate, outcome and live ACs, skipping tasks and epics', () => {
		const rows = increment(
			[
				item(10, 'US7: Join a Pool', { assignees: ['ana', 'rui'], estimate: 8 }),
				item(11, 'US7 Backend: join', { type: 'Task' }),
				item(12, 'E2: Pools', { estimate: null, assignees: [] }),
				item(13, 'US9: Leave a Pool', { status: 'In review', estimate: null, assignees: [] })
			],
			[story('US7', 'O3', [true, false, true]), story('US9', undefined, [false])]
		);
		expect(rows.stories).toEqual([
			{
				id: 'US7',
				number: 10,
				title: 'Join a Pool',
				url: 'https://github.com/o/r/issues/10',
				status: 'Done',
				assignees: ['ana', 'rui'],
				estimate: 8,
				outcome: 'O3',
				acs: 2
			},
			{
				id: 'US9',
				number: 13,
				title: 'Leave a Pool',
				url: 'https://github.com/o/r/issues/13',
				status: 'In review',
				assignees: [],
				estimate: null,
				outcome: null,
				acs: 0
			}
		]);
	});

	it('leaves the stories closed as not planned out, and counts them', () => {
		const rows = increment(
			[item(1, 'US1: Kept'), item(2, 'US2: Dropped', { status: 'Not Planned' })],
			[]
		);
		expect(rows.stories.map((s) => s.id)).toEqual(['US1']);
		expect(rows.dropped.map((s) => s.id)).toEqual(['US2']);
	});

	it('names each missing assignee, estimate, outcome and acceptance test as a gap', () => {
		const rows = increment(
			[item(1, 'US1: Ready'), item(2, 'US2: Bare', { assignees: [], estimate: null })],
			[story('US1', 'O1', [true])]
		);
		expect(rows.gaps).toEqual([
			{ id: 'US2', missing: ['assignee', 'estimate', 'MVP outcome', 'acceptance tests'] }
		]);
	});
});

const cell = (items: number, done: number, points = 0, pointsDone = 0) => ({
	items,
	done,
	points,
	pointsDone,
	unestimated: 0
});
const none = cell(0, 0);
const iteration = (n: number, points: boolean, groups: Iteration['groups']): Iteration => ({
	iteration: n,
	board: 20 + n,
	url: `https://github.com/orgs/o/projects/${20 + n}`,
	points,
	groups
});

describe('velocity', () => {
	it('gives each iteration its done of committed, in points from iteration 3 and items before, and links the tags’ claims', () => {
		const v = velocity(
			[
				iteration(1, false, {
					all: { value: cell(4, 3), enabling: cell(2, 2), bugs: none, unclassified: none }
				}),
				iteration(3, true, {
					planned: {
						value: cell(5, 4, 20, 15),
						enabling: cell(1, 1, 2, 2),
						bugs: none,
						unclassified: none
					},
					added: { value: none, enabling: cell(3, 2, 4, 3), bugs: none, unclassified: none }
				}),
				iteration(4, true, {
					all: { value: cell(2, 1, 10, 6), enabling: none, bugs: none, unclassified: none }
				})
			],
			'o/r'
		);
		const claim = (n: number) =>
			`https://github.com/o/r/blob/iter-${n}/docs/iterations/${n}/CLAIM.md`;
		expect(v).toEqual([
			{ iteration: 0, unit: null, done: 0, total: 0, claim: claim(0) },
			{
				iteration: 1,
				unit: 'items',
				done: 5,
				total: 6,
				claim: claim(1)
			},
			{ iteration: 2, unit: null, done: 0, total: 0, claim: claim(2) },
			{
				iteration: 3,
				unit: 'points',
				done: 20,
				total: 26,
				claim: claim(3)
			},
			{
				iteration: 4,
				unit: 'points',
				done: 6,
				total: 10,
				claim: null
			}
		]);
	});
});
