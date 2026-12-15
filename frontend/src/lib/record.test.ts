import { describe, expect, it } from 'vitest';
import { filterPools, recordFilter, recordHref } from './record.ts';

const pool = (id: string, listed: boolean, viewer_played: boolean) => ({ id, name: id, listed, viewer_played });
const pools = [pool('a', true, false), pool('b', true, true), pool('u', false, true)];

describe('recordFilter', () => {
	it('reads the filter from the URL, and falls back to every Pool', () => {
		expect(recordFilter(new URLSearchParams('show=together'))).toBe('together');
		expect(recordFilter(new URLSearchParams(''))).toBe('all');
		expect(recordFilter(new URLSearchParams('show=mine'))).toBe('all');
	});
});

describe('filterPools', () => {
	it('keeps every Pool, the listed ones, or the ones played together (34.6)', () => {
		expect(filterPools(pools, 'all').map((p) => p.id)).toEqual(['a', 'b', 'u']);
		expect(filterPools(pools, 'listed').map((p) => p.id)).toEqual(['a', 'b']);
		expect(filterPools(pools, 'together').map((p) => p.id)).toEqual(['b', 'u']);
	});
});

describe('recordHref', () => {
	it('leaves the default filter out of the URL', () => {
		expect(recordHref('u1')).toBe('/record/u1');
		expect(recordHref('u1', 'listed')).toBe('/record/u1?show=listed');
	});
});
