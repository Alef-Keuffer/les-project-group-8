import { lineClaim } from '#lib/line.server.ts';
import type { Snapshot } from '#lib/snapshot.ts';
import { increment, velocity, type Iteration } from '#lib/stories.ts';
import type { Report } from '#lib/traceability.ts';
import { view } from '#lib/views.ts';

export function load() {
	const claim = lineClaim('stories');
	const snapshot: Snapshot | null = view('snapshot.json');
	const report: Report | null = view('traceability.json');
	const panel: { available: boolean; iterations: Iteration[] } | null = view('iterations.json');
	const board = snapshot?.board;
	return {
		...claim,
		snapshot: snapshot && {
			ref: snapshot.ref,
			taken: snapshot.taken,
			error: snapshot.errors.board
		},
		board: board ? { number: board.number, title: board.title, url: board.url } : null,
		increment: board ? increment(board.items, report?.stories ?? []) : null,
		velocity: panel?.available ? velocity(panel.iterations, claim.repo) : null
	};
}
