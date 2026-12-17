import { describe, expect, it } from 'vitest';
import { acTagError } from './ac-tags.ts';

describe('acTagError', () => {
	it('accepts tags that match the ids starting the title', () => {
		expect(acTagError('35.1, 35.2, 35.10 Ben asks to join', ['@ac:35.1', '@ac:35.2', '@ac:35.10'])).toBeUndefined();
	});

	it('accepts a title with no ids and no tags, and ignores other tags', () => {
		expect(acTagError('logging out ends the session', ['@slow'])).toBeUndefined();
	});

	it('rejects a missing, extra or unexpected tag', () => {
		expect(acTagError('57.1 asks for an email', [])).toMatch(/57\.1/);
		expect(acTagError('57.1 asks for an email', ['@ac:57.1', '@ac:57.2'])).toMatch(/57\.2/);
		expect(acTagError('a title with no ids', ['@ac:57.1'])).toMatch(/57\.1/);
	});
});
