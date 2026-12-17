<script lang="ts">
	import { resolve } from '$app/paths';
	import Burnup from '#lib/Burnup.svelte';
	import { headline } from '#lib/burnup.ts';
	import LinePage, { type Figure, type Gap } from '#lib/LinePage.svelte';
	import StoryRecording from '#lib/StoryRecording.svelte';

	let { data } = $props();
	const gh = (path: string) => `https://github.com/${data.repo}/${path}`;
	const overall = $derived(data.progress?.available ? data.progress.overall : null);
	const delivered = $derived(data.delivered ?? []);
	const recorded = $derived(delivered.filter((s) => s.gif).length);
	const debt = $derived(delivered.flatMap((s) => s.debt));

	const figures: Figure[] = $derived([
		{
			label: 'MVP progress',
			figure: overall ? `${overall.done}/${overall.total}` : 'n/a',
			visual: overall
				? { kind: 'meter', ratio: overall.total ? overall.done / overall.total : 0 }
				: { kind: 'gap' },
			note: `stories Done in scope: ${headline(data.progress ?? undefined)}`
		},
		...(data.delivered
			? [
					{
						label: 'Delivered',
						figure: String(delivered.length),
						note: `stories on the ${data.board?.title ?? 'iteration'} board`
					},
					{
						label: 'Recorded',
						figure: `${recorded}/${delivered.length}`,
						note: 'delivered stories with a recording'
					},
					{
						label: 'Known debt',
						figure: String(debt.length),
						note: 'open sub-issues labelled debt'
					}
				]
			: [])
	]);
	const gaps: Gap[] = $derived([
		...(data.progress
			? []
			: [
					{ label: 'traceability.json', text: 'Not generated for this build, so no MVP progress.' }
				]),
		...(data.delivered
			? []
			: [
					{
						label: 'increment.json',
						text: 'The iteration board could not be read, so no increment is listed.'
					}
				]),
		...(data.galleryRead
			? delivered
					.filter((s) => !s.gif)
					.map((s) => ({
						label: s.id,
						text: 'No recording in the story gallery.',
						href: `#${s.id}`
					}))
			: [{ label: 'story gallery', text: 'Could not be read, so no recording shows.' }])
	]);
</script>

<svelte:head>
	<title>Product Increment: {data.ref}</title>
</svelte:head>

<LinePage
	line={data.line}
	section={data.section}
	lede="What this build delivered against the MVP: the burn-up across tags, then each story on the iteration's board with its known debt and its recording."
	{figures}
	{gaps}
	source={{
		text: `Generated from traceability.json and increment.json at ${data.target}.`,
		href: data.board?.url ?? gh(`tree/${data.target}/docs/stories`),
		label: data.board ? 'Iteration board' : 'Stories on GitHub'
	}}
>
	{#snippet summary()}
		<ul>
			<li>MVP progress: <b>{headline(data.progress ?? undefined)}</b> Done.</li>
			{#if data.delivered}
				<li>
					<b>{delivered.length} {delivered.length === 1 ? 'story' : 'stories'}</b> on the
					{data.board?.title ?? 'iteration'} board; dropped stories are left out.
				</li>
				<li><b>{recorded} of {delivered.length}</b> have a recording of their outcome.</li>
				<li>
					<b>{debt.length} known debt {debt.length === 1 ? 'item' : 'items'}</b>, listed with their
					story.
				</li>
			{:else}
				<li class="warn">The iteration board could not be read, so no increment is listed.</li>
			{/if}
		</ul>
	{/snippet}

	<section aria-labelledby="burnup">
		<div class="section-h">
			<h2 id="burnup">MVP burn-up</h2>
			<span class="muted">
				Done and in scope per tag; a rise in scope is growth, not a step back.
			</span>
		</div>
		<Burnup
			frozen={data.frozen}
			current={data.progress
				? { label: data.ref, claim: data.claimUrl ?? undefined, progress: data.progress }
				: null}
			repo={data.repo}
			ref={data.ref}
		/>
	</section>

	{#if data.delivered}
		<section class="increment" aria-labelledby="delivered">
			<div class="section-h">
				<h2 id="delivered">Delivered in {data.ref}</h2>
				<span class="muted">
					Each story's last frame is its outcome; it plays on hover, tap or in view.
				</span>
			</div>
			<div class="cards">
				{#each delivered as story (story.id)}
					<article id={story.id} class="card">
						{#if story.gif}
							<StoryRecording
								gif={story.gif}
								still={story.still}
								alt="{story.id} recorded in the app"
							/>
						{:else}
							<p class="none">No recording <span class="pill gap">gap</span></p>
						{/if}
						<h3>
							<a href={gh(`blob/${data.target}/docs/stories/${story.id}.md`)}>{story.id}</a>
							{story.title}
						</h3>
						<p class="meta">
							<span class="pill" class:ok={story.status === 'Done'}>{story.status}</span>
							<span>{story.outcome ?? 'no outcome'}</span>
							<a href={gh(`issues/${story.issue}`)}>#{story.issue}</a>
							{#if story.route}<code>{story.route}</code>{/if}
						</p>
						{#if story.debt.length}
							<ul class="debt" aria-label="Known debt">
								{#each story.debt as d (d.number)}
									<li>
										<span class="pill gap">debt</span>
										<a href={gh(`issues/${d.number}`)}>#{d.number}</a>
										{d.title}
									</li>
								{/each}
							</ul>
						{:else}
							<p class="muted small">No known debt.</p>
						{/if}
					</article>
				{:else}
					<p class="muted">No story on the board.</p>
				{/each}
			</div>
		</section>
	{/if}
	<p class="muted files">
		The data: <a href="{resolve('/')}increment.md"><code>increment.md</code></a>, the Release's
		Product Increment{#if data.galleryUrl}, and the <a href={data.galleryUrl}>
				story gallery
			</a>{/if}.
	</p>
</LinePage>

<style>
	.muted {
		color: var(--text-muted);
	}
	.warn {
		color: var(--warn);
	}
	.small {
		font-size: 13px;
		margin: 0;
	}
	.section-h {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 4px 16px;
	}
	.section-h h2 {
		font-size: 20px;
		margin: 0 0 12px;
	}
	.section-h span {
		font: 12px var(--font-mono);
	}
	.increment {
		margin-top: 32px;
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
		gap: 16px;
	}
	.card {
		display: grid;
		gap: 8px;
		align-content: start;
		min-width: 0;
		border: 1px solid var(--border);
		border-radius: 14px;
		padding: 12px;
		background: var(--surface);
	}
	.card h3 {
		font-size: 15px;
		margin: 4px 0 0;
	}
	.card h3 a {
		font: 600 13px var(--font-mono);
		margin-right: 4px;
	}
	.none {
		display: grid;
		place-items: center;
		gap: 8px;
		aspect-ratio: 16 / 9;
		margin: 0;
		border: 1px dashed var(--border-strong);
		border-radius: 8px;
		color: var(--text-muted);
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
		margin: 0;
		font-size: 13px;
		color: var(--text-muted);
	}
	.debt {
		list-style: none;
		padding: 0;
		margin: 0;
		font-size: 13px;
	}
	.debt li {
		margin: 4px 0;
		overflow-wrap: anywhere;
	}
	.files {
		margin-top: 24px;
		font-size: 13px;
	}
</style>
