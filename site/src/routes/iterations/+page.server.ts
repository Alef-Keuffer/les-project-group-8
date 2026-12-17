import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { viewsDir } from '#lib/env.ts';

type Cell = {
	items: number;
	done: number;
	points: number;
	pointsDone: number;
	unestimated: number;
};
type Kinds = { value: Cell; enabling: Cell; bugs: Cell; unclassified: Cell };
type Entry = {
	number: number;
	title: string;
	url: string;
	kind: keyof Kinds;
	group: string;
	points: number | null;
};
export type Iteration = {
	iteration: number;
	board: number;
	url: string;
	points: boolean;
	start: string | null;
	end: string | null;
	// planned and added when the backlog doc has a start date, else all
	groups: { planned: Kinds; added: Kinds } | { all: Kinds };
	carryOver: Entry[];
	dropped: Entry[];
	flow: { date: string; closed: number }[];
};

// scripts/iteration_panel.py writes iterations.json next to the views; without it, the page says so.
export function load() {
	const file = viewsDir && join(viewsDir, 'iterations.json');
	const data: { available: boolean; iterations: Iteration[] } =
		file && existsSync(file)
			? JSON.parse(readFileSync(file, 'utf8'))
			: { available: false, iterations: [] };
	return { ...data, preview: !viewsDir };
}
