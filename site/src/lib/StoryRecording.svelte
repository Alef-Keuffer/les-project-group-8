<!--
	A story's recording: its still (the last frame, the story's outcome) until it plays.
	It plays on hover, on tap and while scrolled into view; under `prefers-reduced-motion`
	only a click plays it. Used by the story gallery, the home hero and the Product Increment page.
-->
<script lang="ts">
	let { gif, still, alt }: { gif: string; still: string | null; alt: string } = $props();

	let hovered = $state(false);
	let inView = $state(false);
	let clicked = $state(false);
	let reduced = $state(false);
	let playing = $derived(clicked || (!reduced && (hovered || inView)));

	function watch(node: HTMLElement) {
		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		const onMotion = () => (reduced = motion.matches);
		onMotion();
		motion.addEventListener('change', onMotion);
		const observer = new IntersectionObserver(([entry]) => (inView = entry.isIntersecting), {
			threshold: 0.6
		});
		observer.observe(node);
		return () => {
			motion.removeEventListener('change', onMotion);
			observer.disconnect();
		};
	}
</script>

<button
	type="button"
	class="recording"
	aria-pressed={playing}
	aria-label="Play: {alt}"
	onclick={() => (clicked = !clicked)}
	onpointerenter={(e) => e.pointerType === 'mouse' && (hovered = true)}
	onpointerleave={() => (hovered = false)}
	{@attach watch}
>
	{#if playing || still}
		<img src={playing ? gif : still} {alt} loading="lazy" />
	{:else}
		<span class="placeholder">Play recording</span>
	{/if}
</button>

<style>
	.recording {
		display: block;
		width: 100%;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface);
		color: var(--text-muted);
		cursor: pointer;
		overflow: hidden;
		font: inherit;
	}

	.recording:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	img {
		display: block;
		width: 100%;
		height: auto;
		aspect-ratio: 16 / 9;
	}

	.placeholder {
		display: grid;
		place-items: center;
		aspect-ratio: 16 / 9;
	}
</style>
