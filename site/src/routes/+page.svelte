<script lang="ts">
	import Versions from '#lib/Versions.svelte';

	let { data } = $props();
	const intro = $derived(data.sections[0]);
	const sections = $derived(data.sections.slice(1));
	const source = $derived(
		data.path && `https://github.com/${data.repo}/blob/${data.target}/${data.path}`
	);
</script>

<svelte:head>
	<title>PoolWithFriends: {data.ref}</title>
</svelte:head>

<header>
	<Versions current={data.ref} />
	<p>
		<img src="badge.svg" alt="MVP progress" />
		{#if source}
			Rendered from <a href={source}><code>{data.path}</code></a> at <code>{data.target}</code>.
		{/if}
		The <a href="views.md">generated views</a> and their
		<a href="traceability.json">data</a> are also published as files.
	</p>
</header>

<main>
	{#if intro}
		{@html intro.html}
	{:else}
		<h1>No claim on <code>{data.ref}</code></h1>
		<p>See the <a href="views.md">generated views</a>.</p>
	{/if}

	{#each sections as section (section.id)}
		<section>
			<h2 id={section.id}>{section.title}</h2>
			{@html section.html}
			{#each section.views as view (view.title)}
				<details>
					<summary>See the generated view: {view.title}</summary>
					{@html view.html}
				</details>
			{/each}
		</section>
	{/each}
</main>

<style>
	:global(body) {
		font-family: system-ui, sans-serif;
		line-height: 1.5;
		max-width: 60rem;
		margin: 0 auto;
		padding: 1rem;
		color: #1f2328;
		background: #fff;
	}
	:global(table) {
		border-collapse: collapse;
		display: block;
		overflow-x: auto;
	}
	:global(th),
	:global(td) {
		border: 1px solid #d1d9e0;
		padding: 0.25rem 0.5rem;
	}
	header {
		border-bottom: 1px solid #d1d9e0;
	}
	details {
		margin: 0.5rem 0 1rem;
	}
	summary {
		cursor: pointer;
		font-weight: 600;
	}
</style>
