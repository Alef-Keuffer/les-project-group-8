import { lineClaim } from '#lib/line.server.ts';
import { coverage, type Report } from '#lib/traceability.ts';
import { view } from '#lib/views.ts';

export function load() {
	const report: Report | null = view('traceability.json');
	return {
		...lineClaim('acceptance'),
		junit: report?.junit ?? {},
		coverage: report && coverage(report)
	};
}
