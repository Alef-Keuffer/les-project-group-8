<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { siteRoot, versions } from './claim.ts';

	let { current }: { current: string } = $props();
	let published: { dir: string; label: string }[] = $state([]);
	let root = $state('');
	const entries = $derived(published.length ? published : [{ dir: current, label: current }]);

	// The site root's versions.json lists every published directory, so a frozen /iter-N/ still sees later tags.
	onMount(async () => {
		// In the browser, resolve() gives the absolute base path (`/repo/iter-N/`), whatever page this is.
		root = siteRoot(resolve('/').replace(/\/$/, ''));
		try {
			const response = await fetch(`${root}/versions.json`);
			if (response.ok) published = versions(await response.json());
		} catch {
			// Offline or not published yet: the switcher shows this version only.
		}
	});
</script>

<nav aria-label="Versions">
	<ul>
		{#each entries as entry (entry.dir)}
			<li>
				{#if entry.dir === current}
					<strong aria-current="page">{entry.label}</strong>
				{:else}
					<a href="{root}/{entry.dir}/">{entry.label}</a>
				{/if}
			</li>
		{/each}
	</ul>
</nav>

<style>
	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		list-style: none;
		margin: 0;
		padding: 0;
	}
	/* Chips in the product's mono type; the version on show is the accent one. */
	a,
	strong {
		display: inline-block;
		padding: 2px 9px;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text-muted);
		font: 500 12px/1.5 var(--font-mono);
		text-decoration: none;
		white-space: nowrap;
	}
	a:hover {
		color: var(--text);
		border-color: var(--border-strong);
	}
	strong {
		border-color: var(--accent-border);
		background: var(--accent-soft);
		color: var(--text);
	}
</style>
