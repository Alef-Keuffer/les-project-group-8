import { lineClaim } from '#lib/line.server.ts';
import type { Snapshot } from '#lib/snapshot.ts';
import { view } from '#lib/views.ts';

export function load() {
	const snapshot: Snapshot | null = view('snapshot.json');
	return { ...lineClaim('repository'), snapshot };
}
