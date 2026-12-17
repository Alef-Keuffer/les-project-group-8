<script lang="ts">
	import { sortableTables } from '#lib/sortable.ts';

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

	<article class="doc" {@attach sortableTables}>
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
