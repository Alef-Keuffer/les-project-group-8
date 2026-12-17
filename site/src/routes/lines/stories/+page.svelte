<script lang="ts">
	import { resolve } from '$app/paths';
	import LinePage, { type Figure, type Gap } from '#lib/LinePage.svelte';

	let { data } = $props();
	const inc = $derived(data.increment);
	const stories = $derived(inc?.stories ?? []);
	const v = $derived(data.velocity);
	const ready = $derived(stories.length - (inc?.gaps.length ?? 0));
	const points = $derived(stories.reduce((t, s) => t + (s.estimate ?? 0), 0));
	const owners = $derived([...new Set(stories.flatMap((s) => s.assignees))].sort());
	// Bars in points and bars in items are scaled apart: the two units do not compare (docs/pipeline.md).
	const peak = (unit: string | null) =>
		Math.max(1, ...(v ?? []).filter((it) => it.unit === unit).map((it) => it.done));
	const acs = (id: string) => `${resolve('/lines/acceptance')}/#${id}`;

	const figures: Figure[] = $derived([
		...(inc
			? [
					{
						label: 'Stories in this increment',
						figure: String(stories.length),
						note: `${inc.dropped.length} dropped as not planned`
					},
					{
						label: 'Ready',
						figure: `${ready}/${stories.length}`,
						visual: { kind: 'meter' as const, ratio: stories.length ? ready / stories.length : 0 },
						note: 'assignee, estimate, MVP outcome and acceptance tests'
					},
					{ label: 'Points estimated', figure: String(points) },
					{
						label: 'Assignees',
						figure: String(owners.length),
						visual: { kind: 'chips' as const, items: owners }
					}
				]
			: []),
		...(v
			? [
					{
						label: 'Velocity',
						figure: `${v.at(-1)?.done ?? 0}`,
						note: `${v.at(-1)?.unit ?? ''} done in iteration ${v.at(-1)?.iteration}`
					}
				]
			: [])
	]);
	const gaps: Gap[] = $derived([
		...(!data.snapshot
			? [
					{
						label: 'snapshot.json',
						text: 'Not taken for this build, so no story from the board is shown.'
					}
				]
			: !data.board
				? [
						{
							label: 'snapshot: board',
							text: `The board could not be read from GitHub: ${data.snapshot.error ?? 'no board'}`
						}
					]
				: []),
		...(!v
			? [
					{
						label: 'iterations.json',
						text: 'The iteration boards could not be read, so no velocity.'
					}
				]
			: []),
		...(inc?.gaps ?? []).map((g) => ({
			label: g.id,
			text: `No ${g.missing.join(', no ')}.`,
			href: `#${g.id}`
		}))
	]);
</script>

<svelte:head>
	<title>User Stories: {data.ref}</title>
</svelte:head>

<LinePage
	line={data.line}
	section={data.section}
	lede="The stories in this increment, from the iteration board frozen with this build: who owns each, its estimate, the MVP outcome it serves and its acceptance tests. Below, the velocity of every iteration so far."
	{figures}
	{gaps}
	source={{
		text: data.snapshot
			? `Board snapshot taken ${data.snapshot.taken} for ${data.snapshot.ref}.`
			: 'No GitHub snapshot in this build.',
		href: data.board?.url ?? `https://github.com/${data.repo}/issues?q=is%3Aissue+US`,
		label: data.board ? `Board #${data.board.number} on GitHub` : 'Issues on GitHub'
	}}
>
	{#snippet summary()}
		{#if inc}
			<ul>
				<li>
					<b>{stories.length} stories</b> on the board, {points} points, by {owners.length} assignees.
				</li>
				<li>
					<b>{ready} of {stories.length}</b> have an assignee, an estimate, an MVP outcome and acceptance
					tests.
				</li>
				{#if inc.dropped.length}
					<li>
						<b>{inc.dropped.length}</b> closed as not planned: {inc.dropped
							.map((s) => s.id)
							.join(', ')}.
					</li>
				{/if}
			</ul>
		{:else}
			<p class="warn">No board in this build's GitHub snapshot, so there are no stories to list.</p>
		{/if}
	{/snippet}

	{#if v}
		<section aria-labelledby="velocity">
			<div class="section-h">
				<h2 id="velocity">Velocity per iteration</h2>
				<span class="muted">Done of committed. Iterations 1–2 count items, 3 on count points.</span>
			</div>
			<div class="chart">
				{#each v as it (it.iteration)}
					<a
						class="col"
						class:zero={!it.unit}
						href={it.claim ?? resolve('/')}
						title="Iteration {it.iteration}: {it.unit
							? `${it.done} of ${it.total} ${it.unit} done`
							: 'no board'}. Opens its claim."
					>
						<span class="val">
							{it.unit ? `${it.done} ${it.unit === 'points' ? 'pts' : 'items'}` : 'no board'}
						</span>
						<i style:height="{it.unit ? Math.max(4, (it.done / peak(it.unit)) * 100) : 2}%"></i>
						<small>{it.claim ? `iter-${it.iteration}` : 'this build'}</small>
					</a>
				{/each}
			</div>
		</section>
	{/if}

	{#if inc}
		<section aria-labelledby="stories" class="list">
			<div class="section-h">
				<h2 id="stories">Stories in this increment</h2>
				{#if data.board}<span class="muted">{data.board.title}</span>{/if}
			</div>
			<div class="table">
				<table>
					<thead>
						<tr>
							<th>Story</th><th>Assignee</th><th>Estimate</th><th>MVP outcome</th><th>
								Acceptance tests
							</th><th>Status</th>
						</tr>
					</thead>
					<tbody>
						{#each stories as s (s.id)}
							<tr id={s.id}>
								<td><a href={s.url}><code>{s.id}</code></a> {s.title}</td>
								<td>
									{#if s.assignees.length}{s.assignees.join(', ')}{:else}<span class="pill gap">
											none
										</span>{/if}
								</td>
								<td>
									{#if s.estimate !== null}{s.estimate}{:else}<span class="pill gap">
											none
										</span>{/if}
								</td>
								<td>
									{#if s.outcome}<code>{s.outcome}</code>{:else}<span class="pill gap">
											none
										</span>{/if}
								</td>
								<td>
									{#if s.acs}<a href={acs(s.id)}>{s.acs} ACs</a>{:else}<span class="pill gap">
											none
										</span>{/if}
								</td>
								<td>
									<span class="pill" class:ok={s.status === 'Done'}>{s.status ?? 'no status'}</span>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{/if}
	<p class="muted files">
		The data: {#if data.snapshot}<a href="{resolve('/')}snapshot.json">
				<code>snapshot.json</code>
			</a>{:else}<code>snapshot.json</code>{/if} (the board),
		<code>iterations.json</code> (velocity). Per-iteration detail, planned against added and
		carry-over, is on the
		<a href={resolve('/iterations')}>Iterations page</a>.
	</p>
</LinePage>

<style>
	.muted {
		color: var(--text-muted);
	}
	.warn {
		color: var(--warn);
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
	.chart {
		display: flex;
		align-items: stretch;
		gap: 12px;
		height: 180px;
		padding: 12px;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
	}
	.col {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		align-items: center;
		gap: 4px;
		text-decoration: none;
	}
	.col i {
		width: 100%;
		max-width: 64px;
		background: var(--accent);
		border-radius: 3px 3px 0 0;
	}
	.col.zero i {
		background: var(--border-strong);
	}
	.val,
	.col small {
		font: 11px var(--font-mono);
		color: var(--text-subtle);
		white-space: nowrap;
	}
	.col:hover i,
	.col:focus-visible i {
		outline: 2px solid var(--text);
		outline-offset: 1px;
	}
	.list {
		margin-top: 28px;
	}
	.table {
		overflow-x: auto;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
	}
	/* site.css makes every table its own scroll block; here the framed .table scrolls instead. */
	table {
		display: table;
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
	}
	th,
	td {
		text-align: left;
		padding: 8px 12px;
		border-top: 1px solid var(--border);
		vertical-align: top;
	}
	thead th {
		border-top: 0;
		font: 11px var(--font-mono);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-subtle);
	}
	td:first-child {
		min-width: 220px;
	}
	tr:target {
		background: var(--surface-hover);
	}
	.files {
		margin-top: 24px;
		font-size: 13px;
	}
</style>
