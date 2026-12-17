import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { viewsDir } from '#lib/env.ts';

type Cell = { points: number; done: number; items: number; unestimated: number };
type Group = { value: Cell; enabling: Cell; bugs: Cell };
export type Iteration = {
	iteration: number;
	board: number;
	url: string;
	start: string;
	end: string | null;
	planned: Group;
	added: Group;
	carryOver: {
		number: number;
		title: string;
		url: string;
		kind: keyof Group;
		points: number | null;
	}[];
	dropped: number;
	flow: { date: string; points: number }[];
};

// scripts/iteration_panel.py writes iterations.json next to the views; without it, the page says so.
export function load() {
	const file = viewsDir && join(viewsDir, 'iterations.json');
	const data: { available: boolean; iterations: Iteration[] } =
		file && existsSync(file)
			? JSON.parse(readFileSync(file, 'utf8'))
			: { available: false, iterations: [] };
	return data;
}
