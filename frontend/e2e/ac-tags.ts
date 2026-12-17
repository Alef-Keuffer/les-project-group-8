import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';

// Acceptance specs name the ACs a test checks twice: its title starts with their ids ('57.1, 57.2 …'), and
// it carries one `@ac:<id>` tag per id (grilling Q9). A test that checks none instead carries the annotation
// `{ type: 'no-ac', description: '<reason>' }`, like the backend's `no_ac` marker. Undefined when the test
// is marked correctly, else what is wrong.
export function acTagError(
	title: string,
	tags: string[],
	annotations: { type: string; description?: string }[] = []
): string | undefined {
	const fromTitle = title.match(/^\d+\.\d+(?:, \d+\.\d+)*(?= )/)?.[0].split(', ') ?? [];
	const fromTags = tags.filter((tag) => tag.startsWith('@ac:')).map((tag) => tag.slice('@ac:'.length));
	if (fromTitle.join() !== fromTags.join()) {
		return `the title starts with AC ids [${fromTitle}] but the @ac tags name [${fromTags}]`;
	}
	const reasons = annotations.filter((a) => a.type === 'no-ac').map((a) => a.description?.trim());
	if (fromTags.length && reasons.length) return `it has both AC ids [${fromTags}] and a no-ac annotation`;
	if (!fromTags.length && !(reasons.length && reasons.every(Boolean))) {
		return "it names no AC; start the title with AC ids and tag them, or add a { type: 'no-ac', description: '<reason>' } annotation";
	}
}

// Playwright's JUnit reporter drops tags but writes annotations as properties, so each @ac tag becomes an
// `ac` annotation: the same `<property name="ac">` the backend's JUnit has (backend/tests/ac_markers.py).
export const test = base.extend<{ acTags: void }>({
	acTags: [
		async ({}, use, testInfo) => {
			const error = acTagError(testInfo.title, testInfo.tags, testInfo.annotations);
			if (error) throw new Error(error);
			for (const tag of testInfo.tags) {
				if (tag.startsWith('@ac:')) testInfo.annotations.push({ type: 'ac', description: tag.slice('@ac:'.length) });
			}
			await use();
		},
		{ auto: true }
	]
});
