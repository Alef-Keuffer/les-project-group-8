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
		gap: 0.75rem;
		list-style: none;
		margin: 0;
		padding: 0;
	}
</style>
