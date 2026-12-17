/**
 * Opens every collapsed `<details>` around the element a URL hash names, and scrolls to it, so a link to a section, a
 * heading inside one, a heat cell or a gap shows its target. Call it from an `$effect` on `page.url.hash`, not on
 * `hashchange`: SvelteKit follows a same-page hash link with pushState, which fires none.
 */
export function openHash(hash: string) {
	const id = decodeURIComponent(hash.slice(1));
	const target = id && document.getElementById(id);
	if (!target) return;
	for (let el = target.closest('details'); el; el = el.parentElement?.closest('details') ?? null)
		el.open = true;
	target.scrollIntoView();
}
