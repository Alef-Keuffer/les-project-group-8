<script lang="ts">
	import { resolve } from '$app/paths';

	let { data } = $props();

	const KINDS = [
		['value', 'Value (stories)'],
		['enabling', 'Enabling (Tasks outside a story)'],
		['bugs', 'Bugs'],
		['unclassified', 'Unclassified (any other issue)']
	] as const;
	const GROUPS: Record<string, string> = {
		planned: 'Planned',
		added: 'Added mid-iteration',
		all: 'On the board (no start date, so no split)'
	};
	const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
	const pts = (n: number) => plural(n, 'point');
	const items = (n: number) => plural(n, 'item');
	// A points panel (iteration 3 on) or a counts-only one (iterations 1 and 2).
	const amount = (usesPoints: boolean, n: number) => (usesPoints ? pts(n) : items(n));
</script>

<svelte:head>
	<title>Iterations: {data.ref}</title>
</svelte:head>

<main>
	<h1>Iterations</h1>
	<p>
		The stories in this increment and the velocity per iteration are on the
		<a href={resolve('/lines/stories')}>User Stories line page</a>; this page is each iteration's
		detail.
	</p>
	<p>
		Each iteration in its own unit: from iteration 3 on, points are the board's
		<code>Estimate</code>, and iteration 3 and 4 points are different scales, so no figure compares
		iterations; iterations 1 and 2 had no Estimates, so they count items. <strong>Planned</strong>
		is what was on the board by the end of the start day in the iteration's backlog doc; an iteration
		ends when its board is closed. A Task under a story is counted in its story, never on its own.
	</p>

	{#if data.preview}
		<p>This local preview has no published views, so it shows no iteration data.</p>
	{:else if !data.available}
		<p>Not available: the iteration boards could not be read when this version was published.</p>
	{:else if !data.iterations.length}
		<p>No iteration boards yet.</p>
	{/if}

	{#each data.iterations.toReversed() as it (it.iteration)}
		{@const peak = Math.max(1, ...it.flow.map((day) => day.closed))}
		{@const groups = Object.entries(it.groups)}
		<section>
			<h2 id="iteration-{it.iteration}">Iteration {it.iteration}</h2>
			<p>
				<a href={it.url}>Board #{it.board}</a>,
				{it.start ? `planned by ${it.start}` : 'no start date in its backlog doc'},
				{it.end ? `ended ${it.end}` : 'open'}.
			</p>

			<table>
				<caption>
					Done of {it.start ? 'planned' : 'all'}, in {it.points ? 'points' : 'items'}
				</caption>
				<thead>
					<tr>
						<th>Kind</th>
						{#each groups as [group] (group)}<th>{GROUPS[group]}</th>{/each}
					</tr>
				</thead>
				<tbody>
					{#each KINDS as [kind, label] (kind)}
						<tr>
							<th scope="row">{label}</th>
							{#each groups as [group, kinds] (group)}
								{@const cell = kinds[kind]}
								<td>
									{#if !cell.items}
										none
									{:else if it.points}
										{cell.pointsDone} of {pts(cell.points)} done
										{#if cell.unestimated}
											<br /><small>
												{cell.unestimated} of {items(cell.items)} without an Estimate, not in the points
											</small>
										{/if}
									{:else}
										{cell.done} of {items(cell.items)} done
									{/if}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>

			{#each [['Dropped (closed as not planned or duplicate)', it.dropped], [it.end ? 'Carried over' : 'Not done yet', it.carryOver]] as const as [heading, entries] (heading)}
				<h3>{heading}: {items(entries.length)}</h3>
				{#if entries.length}
					<ul>
						{#each entries as entry (entry.number)}
							<li>
								<a href={entry.url}>#{entry.number}</a>
								{entry.title} ({entry.kind}{it.points
									? `, ${entry.points == null ? 'no Estimate' : pts(entry.points)}`
									: ''})
							</li>
						{/each}
					</ul>
				{/if}
			{/each}

			<h3>Flow: {it.points ? 'points' : 'items'} closed per day</h3>
			{#if it.flow.length}
				<figure>
					<svg
						viewBox="0 0 {it.flow.length * 12} 100"
						preserveAspectRatio="none"
						role="img"
						aria-label="{it.points
							? 'Points'
							: 'Items'} closed per day in iteration {it.iteration}, by closing date; the table below has the values"
					>
						{#each it.flow as day, i (day.date)}
							<rect
								x={i * 12 + 1}
								y={100 - (day.closed / peak) * 100}
								width="10"
								height={(day.closed / peak) * 100}
							>
								<title>{day.date}: {amount(it.points, day.closed)}</title>
							</rect>
						{/each}
					</svg>
					<figcaption>
						Closed per day, {it.flow[0].date} to {it.flow.at(-1)?.date}; tallest bar
						{amount(it.points, peak)}. Total {amount(
							it.points,
							it.flow.reduce((sum, day) => sum + day.closed, 0)
						)} done.
					</figcaption>
				</figure>
				<details>
					<summary>Closed per day, as a table</summary>
					<table>
						<thead><tr><th>Day</th><th>{it.points ? 'Points' : 'Items'} closed</th></tr></thead>
						<tbody>
							{#each it.flow as day (day.date)}
								<tr><td>{day.date}</td><td>{day.closed}</td></tr>
							{/each}
						</tbody>
					</table>
				</details>
			{:else}
				<p>No days to show.</p>
			{/if}
		</section>
	{/each}
</main>

<style>
	svg {
		width: 100%;
		height: 8rem;
		background: var(--surface-2);
	}
	rect {
		fill: var(--accent);
	}
</style>
