<!--
	The home page's first screen (issue 641): the core user journey as one recording, MVP progress from the
	badge's data (traceability.json `progress`), and the production and staging links the claim gives.
-->
<script lang="ts">
	import { headline, type Published } from './burnup.ts';
	import type { Recorded } from './gallery.ts';
	import StoryRecording from './StoryRecording.svelte';
	import Visual from './Visual.svelte';

	let {
		label,
		source,
		target,
		progress,
		environments,
		journey
	}: {
		label: string;
		source: string | undefined;
		target: string;
		progress: Published | undefined;
		environments: { production: string | null; staging: string | null };
		journey: Recorded | null;
	} = $props();
	const overall = $derived(progress?.available ? progress.overall : null);
</script>

<section class="hero">
	<div>
		<span class="label">{label}</span>
		<h1>Friends call the outcome.<br /><span class="acc">We ship the proof.</span></h1>
		<p class="lede">
			PoolWithFriends lets friend groups predict events together: Picks stay hidden until the
			deadline, and the Leaderboard keeps score.
			{#if source}
				Below, each line of the grading sheet, with the evidence its section of
				<a href={source}><code>CLAIM.md</code></a> links at <code>{target}</code>.
			{:else}
				There is no claim here, so no line below has evidence yet.
			{/if}
		</p>
		<div class="stat">
			{#if overall}
				<b>{overall.done}<span>/{overall.total}</span></b>
				<span class="label">MVP stories Done</span>
				<Visual
					visual={{ kind: 'meter', ratio: overall.total ? overall.done / overall.total : 0 }}
				/>
			{:else}
				<span class="label">MVP progress</span>
				<span class="gap">{headline(progress)}</span>
			{/if}
		</div>
		<div class="actions">
			{#if environments.production}
				<a class="btn primary" href={environments.production}>Open production ↗</a>
			{:else}
				<span class="gap">The claim links no production app.</span>
			{/if}
			{#if environments.staging}
				<a class="btn" href={environments.staging}>Staging ↗</a>
			{:else}
				<span class="gap">The claim links no staging app.</span>
			{/if}
			<a class="btn" href="#lines">Walk the lines ↓</a>
		</div>
	</div>
	<figure class="screen">
		{#if journey?.gif}
			<StoryRecording
				gif={journey.gif}
				still={journey.still}
				alt="The core user journey, recorded as {journey.id}"
			/>
		{:else}
			<p class="gap missing">No recording of the core user journey was published.</p>
		{/if}
		<figcaption class="label">
			<span>The core user journey{journey?.title ? ` · ${journey.id} ${journey.title}` : ''}</span>
			<span>recorded by CI</span>
		</figcaption>
	</figure>
</section>

<style>
	.hero {
		display: grid;
		grid-template-columns: 1.05fr 1fr;
		gap: 40px;
		align-items: center;
		padding: 40px 0 32px;
	}
	h1 {
		font-size: 44px;
		line-height: 1.05;
		letter-spacing: -0.03em;
		font-weight: 800;
		margin: 14px 0;
	}
	.acc {
		color: var(--accent);
	}
	.lede {
		font-size: 17px;
		color: var(--text-muted);
		margin: 0 0 24px;
		max-width: 34em;
	}
	.stat {
		display: grid;
		gap: 6px;
		max-width: 220px;
		margin-bottom: 24px;
	}
	.stat b {
		font-size: 30px;
		letter-spacing: -0.02em;
		line-height: 1;
	}
	.stat b span {
		font-size: 18px;
		color: var(--text-muted);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		align-items: center;
	}
	.btn {
		padding: 9px 16px;
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		font-weight: 600;
		font-size: 14px;
		color: var(--text);
		text-decoration: none;
	}
	.btn:hover {
		background: var(--surface-hover);
	}
	.btn.primary {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-fg);
	}
	.btn.primary:hover {
		background: var(--accent-hover);
	}
	.screen {
		margin: 0;
		padding: 10px;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
	}
	.screen figcaption {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 10px 4px 0;
		text-transform: none;
		letter-spacing: 0;
	}
	.missing {
		display: grid;
		place-items: center;
		aspect-ratio: 16 / 9;
		margin: 0;
	}
	.gap {
		color: var(--warn);
	}
	@media (max-width: 900px) {
		.hero {
			grid-template-columns: 1fr;
			gap: 28px;
			padding-top: 24px;
		}
	}
	@media (max-width: 640px) {
		h1 {
			font-size: 32px;
		}
	}
</style>
