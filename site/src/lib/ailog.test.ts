import { describe, expect, it } from 'vitest';
import { aiLog } from './ailog.ts';

const entry = (fields: string) => `# Decide the testing policy\n\n${fields}\n`;

describe('aiLog', () => {
	it('keeps only raw entries, by their UTC start time, in the order of their names', () => {
		const log = aiLog('docs/iterations/3/ai-log', [
			{ name: '2026-11-25-1028Z-testing-policy.md', markdown: entry('') },
			{ name: 'README.md', markdown: '# Not an entry' },
			{ name: '2026-11-23-1157Z-planning.md', markdown: entry('') },
			{ name: '2026-11-24-1750Z-notes.txt', markdown: '' }
		]);
		expect(log.map((e) => [e.path, e.when])).toEqual([
			['docs/iterations/3/ai-log/2026-11-23-1157Z-planning.md', '2026-11-23 11:57 UTC'],
			['docs/iterations/3/ai-log/2026-11-25-1028Z-testing-policy.md', '2026-11-25 10:28 UTC']
		]);
	});

	it('takes the title and who ran the session', () => {
		const [e] = aiLog('d', [
			{
				name: '2026-11-25-1028Z-x.md',
				markdown: entry('- **Who:** Alef Keuffer.\n- **Tools:** Claude Code (Claude Opus 5.5).')
			}
		]);
		expect(e.title).toBe('Decide the testing policy');
		expect(e.who).toBe('Alef Keuffer');
	});

	it('marks the entries that record a human decision or a miss; "Nothing found" is no miss', () => {
		const log = aiLog('d', [
			{
				name: '2026-11-25-1028Z-a.md',
				markdown: entry(
					'- **What we decided ourselves, and why:** Coverage per layer.\n- **Where it was wrong:** It said there was no policy.'
				)
			},
			{
				name: '2026-11-25-1029Z-b.md',
				markdown: entry('- **Where it was wrong:** Nothing found.')
			},
			{ name: '2026-11-25-1030Z-c.md', markdown: '- **Who:** Pedro.' }
		]);
		expect(log.map((e) => [e.decision, e.miss])).toEqual([
			[true, true],
			[false, false],
			[false, false]
		]);
		expect(log[2].title).toBe('2026-11-25-1030Z-c.md');
	});
});
