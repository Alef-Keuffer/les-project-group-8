<script lang="ts">
	import { sortableTables } from '#lib/sortable.ts';
	import { zoomDiagrams } from '#lib/zoom.ts';

	let { data } = $props();
	const doc = $derived(data.doc);

	/** A link to a section, or to a heading inside one, opens every collapsed section around it. */
	function openHash() {
		const id = decodeURIComponent(location.hash.slice(1));
		const target = id && document.getElementById(id);
		if (!target) return;
		for (let el = target.closest('details'); el; el = el.parentElement?.closest('details') ?? null)
			el.open = true;
		target.scrollIntoView();
	}

	$effect(() => {
		openHash();
		addEventListener('hashchange', openHash);
		return () => removeEventListener('hashchange', openHash);
	});
</script>

<svelte:head>
	<title>{doc.title}: {data.ref}</title>
</svelte:head>

<header class="head">
	<p class="crumbs label"><code>{data.path}</code></p>
	<h1>{doc.title}</h1>
</header>

<div class="layout">
	<nav class="toc" aria-label="Contents">
		<p class="label">Contents</p>
		<ol>
			<li><a href="#summary">Summary</a></li>
			{#each doc.sections as section (section.id)}
				<li><a href={`#${section.id}`}>{section.title}</a></li>
			{/each}
		</ol>
	</nav>

	<article class="doc" {@attach sortableTables} {@attach zoomDiagrams}>
		<section class="summary" class:missing={!doc.summary} aria-labelledby="summary">
			<h2 id="summary" class="label">Summary</h2>
			{#if doc.summary}
				{@html doc.summary}
			{:else}
				<p class="gap">
					No summary: this document does not open with <code>## Summary</code>
					(<a
						href="https://github.com/{data.repo}/blob/{data.target}/docs/writing.md#deliverables-the-executive-summary"
					>
						writing guide
					</a>).
				</p>
			{/if}
		</section>

		{#if doc.intro}{@html doc.intro}{/if}

		{#each doc.sections as section (section.id)}
			<details>
				<summary><h2 id={section.id}>{section.title}</h2></summary>
				{@html section.html}
			</details>
		{/each}

		<p class="source">
			<a href={data.source}>source on <code>{data.ref}</code></a>
		</p>
	</article>
</div>

<style>
	.head {
		margin-left: 260px;
		max-width: 820px;
	}
	.head h1 {
		margin: 8px 0 0;
	}
	.layout {
		display: grid;
		grid-template-columns: 220px minmax(0, 1fr);
		gap: 40px;
		align-items: start;
	}
	.toc {
		position: sticky;
		top: 80px;
		max-height: calc(100vh - 100px);
		padding-top: 16px;
		overflow-y: auto;
		font-size: 13px;
	}
	.toc ol {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
	}
	.toc li {
		margin: 6px 0;
	}
	.toc a {
		color: var(--text-muted);
		text-decoration: none;
	}
	.toc a:hover {
		color: var(--text);
	}
	/* On a phone the contents sit above the document, never over it. */
	@media (max-width: 900px) {
		.head {
			margin-left: 0;
		}
		.layout {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}
		.toc {
			position: static;
			max-height: none;
			border-bottom: 1px solid var(--border);
			padding-bottom: 8px;
		}
	}
	.doc {
		max-width: 820px;
	}
	.crumbs {
		margin: 16px 0 0;
	}
	.summary {
		background: var(--surface);
		border: 1px solid var(--border);
		border-left: 3px solid var(--accent);
		border-radius: 8px;
		padding: 4px 20px;
		margin: 16px 0 24px;
	}
	.summary h2 {
		margin: 14px 0 0;
	}
	.summary.missing {
		border-left-color: var(--warn);
	}
	.gap {
		color: var(--warn);
	}
	details {
		border-top: 1px solid var(--border);
	}
	details > summary {
		list-style: none;
		display: flex;
		align-items: center;
		gap: 10px;
	}
	details > summary::-webkit-details-marker {
		display: none;
	}
	details > summary::before {
		content: '▸';
		font-size: 16px;
		color: var(--text-subtle);
		transition: transform 0.15s;
	}
	details[open] > summary::before {
		transform: rotate(90deg);
	}
	details > summary h2 {
		font-size: 18px;
		margin: 14px 0;
	}
	details[open] {
		padding-bottom: 8px;
	}
	.source {
		margin-top: 32px;
		padding: 10px 14px;
		border: 1px dashed var(--border-strong);
		border-radius: 8px;
		font-size: 13px;
		color: var(--text-muted);
	}
	.doc :global(pre) {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 12px 16px;
		overflow-x: auto;
		font-size: 13px;
		line-height: 1.5;
	}
	.doc :global(:not(pre) > code) {
		background: var(--surface-2);
		border-radius: 4px;
		padding: 0.1em 0.35em;
	}
	.doc :global(table) {
		margin: 12px 0;
		font-size: 14px;
	}
	.doc :global(tbody tr:nth-child(even)) {
		background: var(--surface);
	}
	.doc :global(th .sort) {
		all: unset;
		cursor: pointer;
		font-weight: 600;
	}
	.doc :global(th .sort::after) {
		content: ' ↕';
		color: var(--text-subtle);
	}
	.doc :global(th[aria-sort='ascending'] .sort::after) {
		content: ' ↑';
	}
	.doc :global(th[aria-sort='descending'] .sort::after) {
		content: ' ↓';
	}
	.doc :global(th .sort:focus-visible) {
		outline: 2px solid var(--accent);
	}
	.doc :global(blockquote) {
		margin: 12px 0;
		padding: 0 16px;
		border-left: 3px solid var(--border-strong);
		color: var(--text-muted);
	}
	/* House components (issue 645): chips for references, admonitions, test-id lists, zoomable diagrams. */
	.doc :global(.chip) {
		display: inline-block;
		padding: 0 7px;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		font: 500 0.8em/1.6 var(--font-mono);
		color: var(--text-muted);
		text-decoration: none;
		white-space: nowrap;
	}
	.doc :global(a.chip) {
		border-color: var(--accent-border);
		background: var(--accent-soft);
		color: var(--text);
	}
	.doc :global(a.chip:hover) {
		border-color: var(--accent);
	}
	.doc :global(.chip code) {
		background: none;
		padding: 0;
		font-size: 1em;
	}
	.doc :global(.admonition) {
		margin: 12px 0;
		padding: 2px 16px;
		border: 1px solid var(--accent-border);
		border-left: 3px solid var(--accent);
		border-radius: 8px;
		background: var(--accent-soft);
	}
	.doc :global(.admonition-title) {
		font: 600 11px/1 var(--font-mono);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--accent);
	}
	.doc :global(.admonition:is(.warning, .important)) {
		border-color: var(--warn-border);
		border-left-color: var(--warn);
		background: var(--warn-soft);
	}
	.doc :global(:is(.warning, .important) .admonition-title) {
		color: var(--warn);
	}
	.doc :global(.admonition.caution) {
		border-color: var(--danger-border);
		border-left-color: var(--danger);
		background: var(--danger-soft);
	}
	.doc :global(.caution .admonition-title) {
		color: var(--danger);
	}
	.doc :global(details.tests) {
		border: none;
		padding: 0;
	}
	.doc :global(details.tests > summary) {
		display: list-item;
		color: var(--text-muted);
	}
	.doc :global(button.zoom) {
		all: unset;
		display: inline-block;
		max-width: 100%;
		cursor: zoom-in;
		border-radius: 8px;
	}
	.doc :global(button.zoom:focus-visible) {
		outline: 2px solid var(--accent);
	}
	.doc :global(button.zoom img) {
		display: block;
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 8px;
	}
	.doc :global(figure.diagram) {
		margin: 12px 0;
	}
	.doc :global(dialog.zoomed) {
		width: 100vw;
		height: 100dvh;
		max-width: none;
		max-height: none;
		margin: 0;
		padding: 48px 16px 16px;
		border: none;
		background: var(--bg);
		overflow: auto;
		text-align: center;
	}
	.doc :global(dialog.zoomed::backdrop) {
		background: var(--bg);
	}
	.doc :global(dialog.zoomed img) {
		width: 100%;
		height: auto;
		cursor: zoom-in;
	}
	.doc :global(dialog.zoomed img.large) {
		width: 250%;
		max-width: none;
		cursor: zoom-out;
	}
	.doc :global(dialog.zoomed .close) {
		position: fixed;
		top: 8px;
		right: 12px;
		font-size: 24px;
		background: var(--surface);
		color: var(--text);
		border: 1px solid var(--border);
		border-radius: 8px;
		width: 36px;
		height: 36px;
		cursor: pointer;
	}
	/* highlight.js classes in the product's colours. */
	.doc :global(:is(.hljs-keyword, .hljs-selector-tag, .hljs-built_in, .hljs-type)) {
		color: var(--text);
		font-weight: 600;
	}
	.doc :global(:is(.hljs-string, .hljs-attr, .hljs-symbol, .hljs-template-variable)) {
		color: var(--warn);
	}
	.doc :global(:is(.hljs-number, .hljs-literal, .hljs-variable, .hljs-title)) {
		color: var(--danger);
	}
	.doc :global(:is(.hljs-comment, .hljs-meta, .hljs-quote)) {
		color: var(--text-subtle);
		font-style: italic;
	}
</style>
