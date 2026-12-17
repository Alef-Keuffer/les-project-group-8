import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Every deliverable the claim links opens with `## Summary` as its first `##` section (docs/writing.md, ADR 0017).
const root = new URL('../../../', import.meta.url);
const iteration = 4;
const claim = new URL(`docs/iterations/${iteration}/CLAIM.md`, root);

/** The iteration's deliverables before its claim exists; once it does, every Markdown file it links is added. */
const deliverables = new Set([
	'docs/mvp.md',
	'docs/testing.md',
	'docs/data-model.md',
	'docs/pipeline.md',
	`docs/iterations/${iteration}/i04.d008-iteration-backlog.md`,
	`docs/iterations/${iteration}/i04.d009-retrospective.md`
]);
if (existsSync(claim))
	for (const [, path] of readFileSync(claim, 'utf8').matchAll(
		new RegExp(`/blob/iter-${iteration}/([^)#?\\s]+\\.md)`, 'g')
	))
		deliverables.add(path);

describe('every deliverable the claim links opens with a summary', () => {
	it.each([...deliverables])('%s', (path) => {
		const firstSection = readFileSync(new URL(path, root), 'utf8').match(/^## (.*)$/m)?.[1];
		expect(firstSection).toBe('Summary');
	});
});
