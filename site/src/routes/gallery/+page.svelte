<script lang="ts">
	import StoryRecording from '#lib/StoryRecording.svelte';

	let { data } = $props();
</script>

<svelte:head>
	<title>PoolWithFriends: story gallery</title>
</svelte:head>

<main>
	<h1>Story gallery</h1>
	<p>
		Each story's recording, made by the Stories workflow, with its derived status. A card shows the
		recording's last frame, the story's outcome; it plays on hover, on tap or in view.
		{#if data.readme}
			They come from the <a href={data.readme}>story gallery</a>.
		{:else}
			The story gallery could not be read, so no recordings show.
		{/if}
	</p>

	<div class="cards">
		{#each data.stories as story (story.id)}
			<section id={story.id.toLowerCase()} class="card">
				<h2>{story.id}{story.title ? `: ${story.title}` : ''}</h2>
				<p>Status: {story.status ?? 'not in the generated views'}</p>
				{#if story.gif}
					<StoryRecording
						gif={story.gif}
						still={story.still}
						alt="{story.id} recorded in the app"
					/>
				{:else}
					<p>No recording.</p>
				{/if}
			</section>
		{:else}
			<p>No stories to show.</p>
		{/each}
	</div>
</main>

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
		gap: 16px;
	}

	.card {
		min-width: 0;
	}

	.card h2 {
		font-size: 1rem;
		margin: 0 0 4px;
	}

	.card p {
		margin: 0 0 8px;
		color: var(--text-muted);
	}
</style>
