<script lang="ts">
	let { data } = $props();
</script>

<svelte:head>
	<title>PoolWithFriends: story gallery</title>
</svelte:head>

<main>
	<h1>Story gallery</h1>
	<p>
		Each story's GIF, recorded by the Stories workflow, with its derived status.
		{#if data.readme}
			They come from the <a href={data.readme}>story gallery</a>.
		{:else}
			The story gallery could not be read, so no GIFs show.
		{/if}
	</p>

	{#each data.stories as story (story.id)}
		<section id={story.id.toLowerCase()}>
			<h2>{story.id}{story.title ? `: ${story.title}` : ''}</h2>
			<p>Status: {story.status ?? 'not in the generated views'}</p>
			{#if story.gif}
				<img src={story.gif} alt="{story.id} recorded in the app" loading="lazy" />
			{:else}
				<p>No GIF.</p>
			{/if}
		</section>
	{:else}
		<p>No stories to show.</p>
	{/each}
</main>

<style>
	img {
		max-width: 100%;
		border: 1px solid var(--border);
	}
</style>
