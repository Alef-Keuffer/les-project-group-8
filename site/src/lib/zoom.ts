/**
 * Opens a diagram's zoom button full screen (#645): it fits the screen, a click on it shows it at twice the width to
 * scroll around, and Escape, the close button or the backdrop closes it. Pinching zooms further on a phone.
 */
export function zoomDiagrams(node: HTMLElement) {
	const dialog = document.createElement('dialog');
	dialog.className = 'zoomed';
	dialog.innerHTML =
		'<button type="button" class="close" aria-label="Close">×</button><img alt="">';
	const img = dialog.querySelector('img')!;
	dialog.addEventListener('click', (event) => {
		if (event.target === img) img.classList.toggle('large');
		else dialog.close();
	});
	node.append(dialog);
	const open = (event: Event) => {
		const shown = (event.target as Element).closest('button.zoom')?.querySelector('img');
		if (!shown) return;
		img.src = shown.src;
		img.alt = shown.alt;
		img.classList.remove('large');
		dialog.showModal();
	};
	node.addEventListener('click', open);
	return () => {
		node.removeEventListener('click', open);
		dialog.remove();
	};
}
