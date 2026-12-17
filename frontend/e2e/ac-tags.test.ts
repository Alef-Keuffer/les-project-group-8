import { describe, expect, it } from 'vitest';
import { acTagError } from './ac-tags.ts';

const noAc = (description: string) => ({ type: 'no-ac', description });

describe('acTagError', () => {
	it('accepts tags that match the ids starting the title', () => {
		expect(acTagError('35.1, 35.2, 35.10 Ben asks to join', ['@ac:35.1', '@ac:35.2', '@ac:35.10'])).toBeUndefined();
	});

	it('accepts a test with no AC ids that carries a no-ac reason, and ignores other tags', () => {
		expect(acTagError('logging out ends the session', ['@slow'], [noAc('checks no story AC')])).toBeUndefined();
	});

	it('rejects a test with neither AC ids nor a no-ac reason', () => {
		expect(acTagError('logging out ends the session', [])).toMatch(/no-ac/);
		expect(acTagError('logging out ends the session', [], [noAc(' ')])).toMatch(/no-ac/);
		expect(acTagError('logging out ends the session', [], [{ type: 'no-ac' }])).toMatch(/no-ac/);
	});

	it('rejects a test with both AC ids and a no-ac reason', () => {
		expect(acTagError('57.1 asks for an email', ['@ac:57.1'], [noAc('checks no story AC')])).toMatch(/both/);
	});

	it('rejects a missing, extra or unexpected tag', () => {
		expect(acTagError('57.1 asks for an email', [])).toMatch(/57\.1/);
		expect(acTagError('57.1 asks for an email', ['@ac:57.1', '@ac:57.2'])).toMatch(/57\.2/);
		expect(acTagError('a title with no ids', ['@ac:57.1'], [noAc('checks no story AC')])).toMatch(/57\.1/);
	});
});
