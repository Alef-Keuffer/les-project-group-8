<script lang="ts">
	import { resolve } from '$app/paths';
	import LinePage, { type Figure, type Gap } from '#lib/LinePage.svelte';
	import { health } from '#lib/snapshot.ts';

	let { data } = $props();
	const snap = $derived(data.snapshot);
	const h = $derived(snap && health(snap));
	const closed = $derived(
		snap?.issues?.filter((i) => i.closed && i.stateReason !== 'NOT_PLANNED') ?? null
	);
	const assigned = $derived(closed?.filter((i) => i.assignees.length).length ?? 0);
	const max = $derived(Math.max(1, ...(h?.days.map((d) => d.pulls.length) ?? [])));
	const date = (iso: string) => iso.slice(0, 10);

	const figures: Figure[] = $derived([
		...(h
			? [
					{
						label: 'Pull requests merged',
						figure: String(h.merged.length),
						visual: { kind: 'bars' as const, values: h.days.map((d) => d.pulls.length) },
						note: `${h.days.length} days since ${snap?.base ?? 'the start'}`
					},
					{
						label: 'Approved',
						figure: `${h.approved}/${h.merged.length}`,
						visual: {
							kind: 'meter' as const,
							ratio: h.merged.length ? h.approved / h.merged.length : 0
						},
						note: 'by someone other than the author'
					},
					{
						label: 'Authors',
						figure: String(h.authors.length),
						visual: { kind: 'chips' as const, items: h.authors }
					}
				]
			: []),
		...(closed
			? [
					{
						label: 'Issues closed',
						figure: String(closed.length),
						note: `${assigned} with an assignee`
					}
				]
			: [])
	]);
	const gaps: Gap[] = $derived(
		!snap
			? [
					{
						label: 'snapshot.json',
						text: 'Not taken for this build, so nothing from GitHub is shown.'
					}
				]
			: [
					...Object.entries(snap.errors).map(([part, reason]) => ({
						label: `snapshot: ${part}`,
						text: `Could not be read from GitHub: ${reason}`
					})),
					...(h?.unapproved ?? []).map((p) => ({
						label: `#${p.number}`,
						text: `Merged with no approval: ${p.title}`,
						href: `#pr-${p.number}`
					}))
				]
	);
</script>

<svelte:head>
	<title>Repository health: {data.ref}</title>
</svelte:head>

<LinePage
	line={data.line}
	section={data.section}
	lede="How the increment came in: the pull requests merged since the last tag, who reviewed them, and the issues closed, from a GitHub snapshot frozen with this build."
	{figures}
	{gaps}
	source={{
		text: snap
			? `Snapshot of GitHub taken ${snap.taken} for ${snap.ref}.`
			: 'No GitHub snapshot in this build.',
		href: snap?.compare?.url ?? `https://github.com/${data.repo}/pulls?q=is%3Apr+is%3Amerged`,
		label: snap?.compare ? `Compare ${snap.compare.base} on GitHub` : 'Pull requests on GitHub'
	}}
>
	{#snippet summary()}
		{#if h}
			<ul>
				<li>
					<b>{h.merged.length} pull requests</b> merged since {snap?.base ?? 'the start'}, by
					<b>{h.authors.length} authors</b>.
				</li>
				<li>
					<b>{h.approved} of {h.merged.length}</b> approved by someone other than the author.
				</li>
				{#if closed}
					<li><b>{closed.length} issues</b> closed, {assigned} of them with an assignee.</li>
				{/if}
				{#if snap?.compare}
					<li><b>{snap.compare.total} commits</b> from {snap.compare.base} to this build.</li>
				{/if}
			</ul>
		{:else}
			<p class="warn">
				{snap
					? 'The snapshot could not read the pull requests, so there is nothing to count.'
					: 'No GitHub snapshot in this build, so there is nothing to count.'}
			</p>
		{/if}
	{/snippet}

	{#if h}
		<section aria-labelledby="timeline">
			<div class="section-h">
				<h2 id="timeline">Pull requests merged per day</h2>
				<span class="muted">{h.days[0]?.day} to {h.days.at(-1)?.day}. Pick a day.</span>
			</div>
			<div class="chart">
				{#each h.days as d (d.day)}
					<a
						class="col"
						class:zero={!d.pulls.length}
						href={d.pulls.length ? `#day-${d.day}` : undefined}
						title="{d.day}: {d.pulls.length} merged"
					>
						<i style:height="{d.pulls.length ? Math.max(6, (d.pulls.length / max) * 100) : 2}%"></i>
						<small>{d.day.slice(8)}</small>
					</a>
				{/each}
			</div>

			<div class="days">
				{#each h.days.filter((d) => d.pulls.length).reverse() as d (d.day)}
					<details id="day-{d.day}">
						<summary>
							<span class="id">{d.day}</span>
							<span class="t">
								{d.pulls.length}
								{d.pulls.length === 1 ? 'pull request' : 'pull requests'}
							</span>
							<span class="pill" class:ok={d.pulls.every((p) => p.approvers.length)}>
								{d.pulls.filter((p) => p.approvers.length).length}/{d.pulls.length} approved
							</span>
						</summary>
						{#each d.pulls as p (p.number)}
							<div class="pr" id="pr-{p.number}">
								<code>#{p.number}</code>
								<div>
									<b>{p.title}</b>
									<span class="muted meta">
										{p.author} into <code>{p.base}</code>, opened {date(p.created)}, merged
										{date(p.merged!)}
									</span>
								</div>
								<span class="right">
									{#if p.approvers.length}
										<span class="pill ok" title="Approved by {p.approvers.join(', ')}">
											{p.approvers.join(', ')}
										</span>
									{:else}
										<span class="pill gap">no approval</span>
									{/if}
									<a class="gh" href={p.url}>GitHub ↗</a>
								</span>
							</div>
						{/each}
					</details>
				{/each}
			</div>
		</section>
	{/if}
	{#if closed?.length}
		<section class="days" aria-label="Issues closed">
			<details id="issues">
				<summary>
					<span class="id">Issues</span>
					<span class="t">{closed.length} closed</span>
					<span class="pill" class:ok={assigned === closed.length}>
						{assigned}/{closed.length} assigned
					</span>
				</summary>
				{#each closed as i (i.number)}
					<div class="pr" id="issue-{i.number}">
						<code>#{i.number}</code>
						<div>
							<b>{i.title}</b>
							<span class="muted meta">
								{i.assignees.length ? `assigned to ${i.assignees.join(', ')}` : 'no assignee'}
							</span>
						</div>
						<span class="right"><a class="gh" href={i.url}>GitHub ↗</a></span>
					</div>
				{/each}
			</details>
		</section>
	{/if}
	{#if snap}
		<p class="muted files">
			The data: <a href="{resolve('/')}snapshot.json"><code>snapshot.json</code></a>.
		</p>
	{/if}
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
		gap: 3px;
		height: 140px;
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
		background: var(--accent);
		border-radius: 3px 3px 0 0;
	}
	.col.zero i {
		background: var(--border-strong);
	}
	.col small {
		font: 10px var(--font-mono);
		color: var(--text-subtle);
	}
	a.col:hover i,
	a.col:focus-visible i {
		outline: 2px solid var(--text);
		outline-offset: 1px;
	}
	.days {
		margin-top: 20px;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		overflow: hidden;
	}
	.days > details + details {
		border-top: 1px solid var(--border);
	}
	.days > details > summary {
		display: grid;
		grid-template-columns: 100px 1fr auto;
		gap: 12px;
		align-items: center;
		padding: 10px 16px;
	}
	.days > details > summary:hover {
		background: var(--surface-hover);
	}
	.id {
		font: 600 12px var(--font-mono);
	}
	.t {
		font-weight: 600;
	}
	.pr {
		display: grid;
		grid-template-columns: 52px 1fr auto;
		gap: 12px;
		align-items: start;
		padding: 8px 16px;
		border-top: 1px solid var(--border);
		font-size: 13px;
	}
	.pr code {
		font-size: 12px;
	}
	.meta {
		display: block;
		font-size: 12px;
	}
	.right {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: center;
		gap: 8px;
	}
	.gh {
		font: 12px var(--font-mono);
		color: var(--text-subtle);
	}
	.files {
		margin-top: 24px;
		font-size: 13px;
	}
	@media (max-width: 640px) {
		.col small {
			display: none;
		}
		.pr {
			grid-template-columns: 44px 1fr;
			padding: 8px 12px;
		}
		.right {
			grid-column: 2;
			justify-content: flex-start;
		}
	}
</style>
