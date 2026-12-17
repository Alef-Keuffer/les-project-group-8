// @ts-nocheck shortcut: not type-checked, as frontend has no Node or pngjs types, add @types/node if more Node scripts land in e2e/.
// Row-aligned diff of two screenshots, for the Diff column of screenshots.yml's PR comment.
// Like a text diff aligns lines, it aligns rows, vertically only: content that only moved is not red.
// Usage: node e2e/screenshot-diff.mjs before.png after.png diff.png
//    or: node e2e/screenshot-diff.mjs --same a.png b.png ... prints each pair with the same pixels and exits 1 when any.
// It exits with 3 and writes nothing when the two images have the same pixels, but for antialiasing: the screen did not change.
// It exits with 2 and writes nothing when under half the before image's rows match, or the widths differ:
// the PR comment then shows before and after with no diff.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import pngjs from 'pngjs';

/** @typedef {{ width: number, height: number, data: Uint8Array }} Image */

/**
 * The row ids of an image: two rows get the same id only when they are identical, each channel rounded down to a multiple of 16.
 * shortcut: two channels just across a multiple of 16 still split a row; compare rows within TOLERANCE if that shows up in diffs.
 * @param {Image} image
 * @param {Map<string, number>} ids shared by both images
 */
function rowIds(image, ids) {
	const stride = image.width * 4;
	return Array.from({ length: image.height }, (_, y) => {
		const key = Buffer.from(image.data.subarray(y * stride, (y + 1) * stride).map((c) => c >> 4)).toString('latin1');
		if (!ids.has(key)) ids.set(key, ids.size);
		return /** @type {number} */ (ids.get(key));
	});
}

/**
 * The longest common subsequence of two lists of row ids, as matched index pairs [i, j] in order.
 * @param {number[]} a
 * @param {number[]} b
 */
function matchedRows(a, b) {
	// Rows that match at the top or bottom need no table: usually most of a screen.
	let top = 0;
	while (top < a.length && top < b.length && a[top] === b[top]) top++;
	let bottom = 0;
	while (bottom < a.length - top && bottom < b.length - top && a[a.length - 1 - bottom] === b[b.length - 1 - bottom]) bottom++;
	const n = a.length - top - bottom;
	const m = b.length - top - bottom;
	// lcs[i * (m + 1) + j]: the LCS length of a[top + i..] and b[top + j..] in the middle.
	const lcs = new Uint32Array((n + 1) * (m + 1));
	for (let i = n - 1; i >= 0; i--) {
		for (let j = m - 1; j >= 0; j--) {
			lcs[i * (m + 1) + j] =
				a[top + i] === b[top + j]
					? lcs[(i + 1) * (m + 1) + j + 1] + 1
					: Math.max(lcs[(i + 1) * (m + 1) + j], lcs[i * (m + 1) + j + 1]);
		}
	}
	/** @type {[number, number][]} */
	const pairs = Array.from({ length: top }, (_, k) => [k, k]);
	for (let i = 0, j = 0; i < n && j < m; ) {
		if (a[top + i] === b[top + j]) pairs.push([top + i++, top + j++]);
		else if (lcs[(i + 1) * (m + 1) + j] >= lcs[i * (m + 1) + j + 1]) i++;
		else j++;
	}
	for (let k = bottom; k > 0; k--) pairs.push([a.length - k, b.length - k]);
	return pairs;
}

/**
 * A mark: turns a source pixel's channel k into the diff's, moved `amount` of the way toward `color`.
 * Per channel, not per [r, g, b] array: allocating arrays per pixel made paint most of a tall screen's diff time.
 * @param {number[]} color @param {number} amount
 */
const tint = (color, amount) => (/** @type {number} */ c, /** @type {number} */ k) => Math.round(c + (color[k] - c) * amount);
const same = tint([255, 255, 255], 0.75);
const added = tint([0, 255, 0], 0.5);
const removed = tint([255, 0, 0], 0.5);
const red = tint([255, 0, 0], 1);

// The most a channel may differ, out of 255, for two pixels to count as the same: antialiasing differs a little between runners.
const TOLERANCE = 16;
// A few pixels of text antialias further apart, up to STRAY_TOLERANCE: runners showed deltas of 14 to 35 on at most 7 pixels.
// Fewer than a 3x3 dot, so a recoloured dot still counts as a change.
const STRAY_PIXELS = 8;
const STRAY_TOLERANCE = 40;

/** Whether a's pixel at byte offset i and b's at j differ by more than `tolerance` in some channel. @param {Uint8Array} a @param {number} i @param {Uint8Array} b @param {number} j */
const pixelDiffers = (a, i, b, j, tolerance = TOLERANCE) => {
	for (let c = 0; c < 4; c++) if (Math.abs(a[i + c] - b[j + c]) > tolerance) return true;
	return false;
};

/**
 * Whether two screenshots have the same size and pixels, within TOLERANCE but for STRAY_PIXELS within STRAY_TOLERANCE,
 * whatever their PNG encoding.
 * @param {Image} before
 * @param {Image} after
 */
export function sameImage(before, after) {
	if (before.width !== after.width || before.height !== after.height) return false;
	let stray = 0;
	for (let i = 0; i < before.data.length; i += 4) {
		if (!pixelDiffers(before.data, i, after.data, i)) continue;
		if (pixelDiffers(before.data, i, after.data, i, STRAY_TOLERANCE) || ++stray > STRAY_PIXELS) return false;
	}
	return true;
}

/**
 * Every pair of images, by name, that `sameImage` finds alike: for stories.yml, two gallery stills that look the same.
 * @param {Map<string, Image>} images
 * @returns {[string, string][]}
 */
export function samePairs(images) {
	const named = [...images];
	return named.flatMap(([a, image], i) =>
		named.slice(i + 1).flatMap(([b, other]) => (sameImage(image, other) ? [[a, b]] : []))
	);
}

/**
 * The row-aligned diff of two screenshots, or null when under half the before image's rows match or the widths differ.
 * @param {Image} before
 * @param {Image} after
 * @returns {Image | null}
 */
export function diffImage(before, after) {
	if (before.width !== after.width) return null;
	const ids = new Map();
	const pairs = matchedRows(rowIds(before, ids), rowIds(after, ids));
	if (pairs.length < before.height / 2) return null;

	const width = after.width;
	/** @type {Uint8Array[]} */
	const rows = [];
	/** @param {Image} image @param {number} y @param {(x: number) => (c: number, k: number) => number} markAt pixel x's mark */
	const paint = (image, y, markAt) => {
		const row = new Uint8Array(width * 4);
		for (let x = 0; x < width; x++) {
			const i = (y * width + x) * 4;
			const mark = markAt(x);
			for (let k = 0; k < 3; k++) row[x * 4 + k] = mark(image.data[i + k], k);
			row[x * 4 + 3] = 255;
		}
		rows.push(row);
	};
	/** Whether pixel x differs between before's row y and after's row v. @param {number} y @param {number} v @param {number} x */
	const differs = (y, v, x) => pixelDiffers(before.data, (y * width + x) * 4, after.data, (v * width + x) * 4);

	let i = 0;
	let j = 0;
	// Between two matched rows: the before image's rows there were removed, the after image's added.
	for (const [nextI, nextJ] of [...pairs, [before.height, after.height]]) {
		if (nextI - i === nextJ - j) {
			for (; j < nextJ; i++, j++) paint(after, j, (x) => (differs(i, j, x) ? red : same));
		}
		for (; i < nextI; i++) paint(before, i, () => removed);
		for (; j < nextJ; j++) paint(after, j, () => added);
		i++;
		if (j < after.height) paint(after, j++, () => same);
	}

	const data = new Uint8Array(width * rows.length * 4);
	rows.forEach((row, y) => data.set(row, y * width * 4));
	return { width, height: rows.length, data };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === '--same') {
	const files = process.argv.slice(3);
	const pairs = samePairs(new Map(files.map((file) => [file, pngjs.PNG.sync.read(readFileSync(file))])));
	for (const [a, b] of pairs) console.log(`${a} ${b}`);
	process.exit(pairs.length ? 1 : 0);
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const [before, after, out] = process.argv.slice(2);
	const [was, is] = [before, after].map((file) => pngjs.PNG.sync.read(readFileSync(file)));
	if (sameImage(was, is)) process.exit(3);
	const diff = diffImage(was, is);
	if (!diff) process.exit(2);
	writeFileSync(out, pngjs.PNG.sync.write(diff));
}
