import { describe, expect, it } from 'vitest';
import { PRODUCT_NAME, pageTitle } from './site.ts';

describe('pageTitle', () => {
	it('returns the product name when given no parts', () => {
		expect(pageTitle()).toBe(PRODUCT_NAME);
	});

	it('joins a single part with the product name', () => {
		expect(pageTitle('Log in')).toBe(`Log in · ${PRODUCT_NAME}`);
	});

	it('joins multiple parts in order', () => {
		expect(pageTitle('Members', 'World Cup')).toBe(`Members · World Cup · ${PRODUCT_NAME}`);
	});

	it('skips empty and nullish parts', () => {
		expect(pageTitle('Members', undefined, null, '')).toBe(`Members · ${PRODUCT_NAME}`);
	});
});
