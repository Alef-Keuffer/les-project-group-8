<script lang="ts">
	let { data } = $props();

	const KINDS = [
		['value', 'Value (stories)'],
		['enabling', 'Enabling (Tasks outside a story)'],
		['bugs', 'Bugs']
	] as const;
	const pts = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
	const items = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;
</script>

<svelte:head>
	<title>Iterations: {data.ref}</title>
</svelte:head>

<main>
	<h1>Iterations</h1>
	<p>
		Each iteration in its own unit: points are the board's <code>Estimate</code>, and iteration 3
		and 4 points are different scales, so no figure compares iterations. An iteration starts the day
		after its board was created, so <strong>planned</strong> is what was on the board by then; it ends
		when the board is closed. A Task under a story is counted in its story, never on its own.
	</p>

	{#if !data.available}
		<p>Not available: the iteration boards could not be read when this version was published.</p>
	{/if}

	{#each data.iterations.toReversed() as it (it.iteration)}
		{@const max = Math.max(1, ...it.flow.map((d) => d.points))}
		<section>
			<h2 id="iteration-{it.iteration}">Iteration {it.iteration}</h2>
			<p>
				<a href={it.url}>Board #{it.board}</a>, from {it.start}
				{it.end ? `to ${it.end}` : '(open)'}.
			</p>

			<table>
				<caption>Done of planned, in points</caption>
				<thead>
					<tr><th>Kind</th><th>Planned</th><th>Added mid-iteration</th></tr>
				</thead>
				<tbody>
					{#each KINDS as [k, label] (k)}
						<tr>
							<th scope="row">{label}</th>
							{#each [it.planned[k], it.added[k]] as cell, i (i)}
								<td>
									{#if cell.items}
										{cell.done} of {pts(cell.points)} done
										{#if cell.unestimated}
											<br /><small>
												{cell.unestimated} of {items(cell.items)} without an Estimate, not in the points
											</small>
										{/if}
									{:else}
										none
									{/if}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
			{#if it.dropped}
				<p>{items(it.dropped)} closed as not planned or duplicate, not counted.</p>
			{/if}

			<h3>{it.end ? 'Carried over' : 'Not done yet'}: {items(it.carryOver.length)}</h3>
			{#if it.carryOver.length}
				<ul>
					{#each it.carryOver as c (c.number)}
						<li>
							<a href={c.url}>#{c.number}</a>
							{c.title} ({c.kind}, {c.points == null ? 'no Estimate' : pts(c.points)})
						</li>
					{/each}
				</ul>
			{/if}

			<h3>Flow: points closed per day</h3>
			<figure>
				<svg
					viewBox="0 0 {it.flow.length * 12} 100"
					preserveAspectRatio="none"
					role="img"
					aria-label="Points closed per day in iteration {it.iteration}, by closing date; the table below has the values"
				>
					{#each it.flow as d, i (d.date)}
						<rect
							x={i * 12 + 1}
							y={100 - (d.points / max) * 100}
							width="10"
							height={(d.points / max) * 100}
						>
							<title>{d.date}: {pts(d.points)}</title>
						</rect>
					{/each}
				</svg>
				<figcaption>
					Points closed per day, {it.flow[0]?.date} to {it.flow.at(-1)?.date}; tallest bar
					{pts(max)}. Total {pts(it.flow.reduce((s, d) => s + d.points, 0))} closed.
				</figcaption>
			</figure>
			<details>
				<summary>Points closed per day, as a table</summary>
				<table>
					<thead><tr><th>Day</th><th>Points closed</th></tr></thead>
					<tbody>
						{#each it.flow as d (d.date)}
							<tr><td>{d.date}</td><td>{d.points}</td></tr>
						{/each}
					</tbody>
				</table>
			</details>
		</section>
	{/each}
</main>

<style>
	svg {
		width: 100%;
		height: 8rem;
		background: #f6f8fa;
	}
	rect {
		fill: #0969da;
	}
</style>
