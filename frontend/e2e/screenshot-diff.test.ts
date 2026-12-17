import { describe, expect, it } from 'vitest';
import { diffImage, sameImage, samePairs } from './screenshot-diff.mjs';

// A grey image, one array of grey levels per row: [[0, 40]] is one row, a black and a dark grey pixel.
function image(rows: number[][]) {
	const width = rows[0].length;
	const data = new Uint8Array(width * rows.length * 4);
	rows.flat().forEach((grey, i) => data.set([grey, grey, grey, 255], i * 4));
	return { width, height: rows.length, data };
}

// The diff's pixels as [r, g, b], row by row.
function pixels(diff: { width: number; height: number; data: Uint8Array } | null) {
	if (!diff) throw new Error('expected a row-aligned diff, got the fallback');
	return Array.from({ length: diff.height }, (_, y) =>
		Array.from({ length: diff.width }, (_, x) => {
			const i = (y * diff.width + x) * 4;
			return [diff.data[i], diff.data[i + 1], diff.data[i + 2]];
		})
	);
}

describe('diffImage', () => {
	it('shows inserted rows in green and the rows around them faded', () => {
		const before = image([[0, 0], [40, 40]]);
		const after = image([[0, 0], [200, 200], [40, 40]]);

		expect(pixels(diffImage(before, after))).toEqual([
			[[191, 191, 191], [191, 191, 191]],
			[[100, 228, 100], [100, 228, 100]],
			[[201, 201, 201], [201, 201, 201]]
		]);
	});

	it('shows removed rows in red where they were removed', () => {
		const before = image([[0, 0], [120, 120], [40, 40]]);
		const after = image([[0, 0], [40, 40]]);

		expect(pixels(diffImage(before, after))).toEqual([
			[[191, 191, 191], [191, 191, 191]],
			[[188, 60, 60], [188, 60, 60]],
			[[201, 201, 201], [201, 201, 201]]
		]);
	});

	it('shows a changed block of the same height in red only on its differing pixels', () => {
		const before = image([[0, 0], [120, 120], [40, 40]]);
		const after = image([[0, 0], [120, 200], [40, 40]]);

		expect(pixels(diffImage(before, after))).toEqual([
			[[191, 191, 191], [191, 191, 191]],
			[[221, 221, 221], [255, 0, 0]],
			[[201, 201, 201], [201, 201, 201]]
		]);
	});

	it('does not mark pixels that differ only by antialiasing noise', () => {
		const before = image([[0, 0], [120, 120], [40, 40]]);
		const after = image([[0, 0], [121, 200], [41, 40]]);

		expect(pixels(diffImage(before, after))).toEqual([
			[[191, 191, 191], [191, 191, 191]],
			[[222, 222, 222], [255, 0, 0]],
			[[202, 202, 202], [201, 201, 201]]
		]);
	});

	it('falls back when under half the before image rows match', () => {
		const before = image([[0, 0], [40, 40], [80, 80]]);

		expect(diffImage(before, image([[200, 200], [160, 160], [40, 40]]))).toBeNull();
		expect(diffImage(before, image([[200, 200], [40, 40], [80, 80]]))).not.toBeNull();
	});
});

describe('sameImage', () => {
	it('is true only for images with the same size and nearly the same pixels', () => {
		const before = image([[0, 0], [40, 40]]);

		expect(sameImage(before, image([[0, 0], [40, 40]]))).toBe(true);
		// Antialiasing differs between runners: a little everywhere, or a lot on a few pixels of text.
		expect(sameImage(before, image([[1, 0], [40, 43]]))).toBe(true);
		expect(sameImage(before, image([[0, 0], [40, 80]]))).toBe(true);
		const wide = (grey: number) => Array<number>(20).fill(grey);
		expect(sameImage(image([wide(0), wide(40)]), image([wide(0), wide(80)]))).toBe(false);
		expect(sameImage(before, image([[0, 0], [40, 40], [40, 40]]))).toBe(false);
		expect(sameImage(before, image([[0, 0, 0], [40, 40, 40]]))).toBe(false);
	});

	it('is false for a small recoloured block, however few its pixels', () => {
		const grey = () => Array.from({ length: 20 }, () => Array<number>(20).fill(40));
		const dot = grey();
		for (let y = 8; y < 11; y++) dot[y].fill(255, 8, 11);

		expect(sameImage(image(grey()), image(dot))).toBe(false);
	});
});

describe('samePairs', () => {
	it('names each pair of images with nearly the same pixels, whatever their encoding', () => {
		const stills = new Map([
			['US1.png', image([[0, 0], [40, 40]])],
			['US2.png', image([[0, 0], [200, 200]])],
			['US3.png', image([[1, 0], [40, 43]])]
		]);

		expect(samePairs(stills)).toEqual([['US1.png', 'US3.png']]);
	});
});
