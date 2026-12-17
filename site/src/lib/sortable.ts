const number = (s: string) => (/^-?\d+(\.\d+)?%?$/.test(s) ? parseFloat(s) : NaN);

/** Two table cells' order: by value when both are numbers, else natural text order; empty cells last. */
export function compareCells(a: string, b: string): number {
	if (!a || !b) return Number(!a) - Number(!b);
	const [x, y] = [number(a), number(b)];
	if (!isNaN(x) && !isNaN(y)) return x - y;
	return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
}

/**
 * Makes every table under `node` sortable: each header cell becomes a button that sorts the rows by its column,
 * ascending then descending, and says so in `aria-sort`.
 */
export function sortableTables(node: HTMLElement) {
	for (const table of node.querySelectorAll('table')) {
		const body = table.tBodies[0];
		if (!body) continue;
		const headers = [...table.querySelectorAll<HTMLTableCellElement>('thead th')];
		headers.forEach((th, column) => {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'sort';
			button.append(...th.childNodes);
			th.append(button);
			button.addEventListener('click', () => {
				const dir = th.getAttribute('aria-sort') === 'ascending' ? -1 : 1;
				for (const other of headers) other.removeAttribute('aria-sort');
				th.setAttribute('aria-sort', dir > 0 ? 'ascending' : 'descending');
				const cell = (row: HTMLTableRowElement) => row.cells[column]?.textContent?.trim() ?? '';
				const rows = [...body.rows].sort((a, b) => dir * compareCells(cell(a), cell(b)));
				body.append(...rows);
			});
		});
	}
}
