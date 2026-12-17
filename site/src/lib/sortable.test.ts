import { describe, expect, it } from 'vitest';
import { compareCells } from './sortable.ts';

describe('compareCells', () => {
	it('orders numbers by value, percentages and points included', () => {
		expect(['10', '9', '100%', '2.5', '-1'].sort(compareCells)).toEqual([
			'-1',
			'2.5',
			'9',
			'10',
			'100%'
		]);
	});

	it('orders text naturally, ignoring case, and puts empty cells last', () => {
		expect(['US10', '', 'us2', 'Bug'].sort(compareCells)).toEqual(['Bug', 'us2', 'US10', '']);
	});
});
