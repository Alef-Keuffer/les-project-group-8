<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { headline, type Published } from '#lib/burnup.ts';
	import { siteRoot, versions } from '#lib/claim.ts';

	let { data } = $props();
	// `progress` is undefined when the tag's traceability.json could not be read.
	type Point = { label: string; claim: string | undefined; progress: Published | undefined };

	const order = (label: string) => Number(/^iter-(\d+)$/.exec(label)?.[1] ?? Infinity);
	const done = (p: Point) => (p.progress?.available ? p.progress.overall.done : null); // an Unknown story would deflate it
	const total = (p: Point) => p.progress?.overall.total ?? null;

	// From iter-4 on, each published tag's own traceability.json, read at view time like the version switcher,
	// so a frozen /iter-N/ still shows later tags. Each tag is fetched on its own: one that fails shows as not
	// available and the others still plot.
	let published: Point[] = $state([]);
	onMount(async () => {
		const root = siteRoot(resolve('/').replace(/\/$/, ''));
		let dirs: string[];
		try {
			dirs = versions(await (await fetch(`${root}/versions.json`)).json())
				.map((v) => v.dir)
				.filter((dir) => dir.startsWith('iter-') && dir !== data.ref);
		} catch {
			return; // offline or not published yet: the chart shows the frozen tags and this version
		}
		const loaded = await Promise.allSettled(
			dirs.map(async (dir) => {
				const response = await fetch(`${root}/${dir}/traceability.json`);
				if (!response.ok) throw new Error(`${dir}: ${response.status}`);
				return (await response.json()).progress as Published;
			})
		);
		published = dirs.map((dir, i) => {
			const result = loaded[i];
			const claim = `https://github.com/${data.repo}/blob/${dir}/docs/iterations/${order(dir)}/CLAIM.md`;
			return {
				label: dir,
				claim,
				progress: result.status === 'fulfilled' ? result.value : undefined
			};
		});
	});

	const points: Point[] = $derived(
		[
			...data.frozen,
			...published,
			...(data.progress ? [{ label: data.ref, claim: data.claim, progress: data.progress }] : [])
		].sort((a, b) => order(a.label) - order(b.label))
	);

	const width = 640;
	const height = 260;
	const pad = { top: 16, right: 16, bottom: 32, left: 40 };
	const top = $derived(Math.max(1, ...points.map((p) => total(p) ?? 0)));
	const x = (i: number) =>
		pad.left + (points.length < 2 ? 0.5 : i / (points.length - 1)) * (width - pad.left - pad.right);
	const y = (v: number) => height - pad.bottom - (v / top) * (height - pad.top - pad.bottom);
	/** The line through each point's value, split into separate runs where a value is missing. */
	const runs = (value: (p: Point) => number | null) => {
		const result: string[][] = [[]];
		points.forEach((p, i) => {
			const v = value(p);
			if (v === null) result.push([]);
			else result[result.length - 1].push(`${x(i)},${y(v)}`);
		});
		return result.filter((run) => run.length).map((run) => run.join(' '));
	};
</script>

<svelte:head>
	<title>MVP progress: {data.ref}</title>
</svelte:head>

<main>
	<h1>MVP progress: {headline(data.progress)}</h1>
	<p>
		Stories Done out of the stories in the MVP's scope, per tag. The in-scope line is the
		denominator: when it rises, the scope grew; Done did not go back. In scope means a story with an
		outcome, not Obsolete, Later or stretch. Iterations 0 to 3 are read from each tag's user-stories
		document, with each story's outcome taken from today's story file and no stretch label; each
		point links its tag's claim.
	</p>

	{#if points.length}
		<svg viewBox="0 0 {width} {height}" role="img" aria-labelledby="burnup-title">
			<title id="burnup-title">MVP burn-up: stories Done and stories in scope, per tag</title>
			<line class="axis" x1={pad.left} y1={y(0)} x2={width - pad.right} y2={y(0)} />
			<text class="tick" x={pad.left - 6} y={y(0)} text-anchor="end">0</text>
			<text class="tick" x={pad.left - 6} y={y(top)} text-anchor="end">{top}</text>
			{#each runs(total) as run, i (i)}<polyline class="total" points={run} />{/each}
			{#each runs(done) as run, i (i)}<polyline class="done" points={run} />{/each}
			{#each points as p, i (p.label)}
				{@const t = total(p)}
				{@const d = done(p)}
				<text class="tick" x={x(i)} y={height - 8} text-anchor="middle">{p.label}</text>
				<a href={p.claim}>
					{#if t !== null}
						<circle class="total" cx={x(i)} cy={y(t)} r="5">
							<title>{p.label}: {t} stories in scope</title>
						</circle>
					{/if}
					{#if d !== null}
						<circle class="done" cx={x(i)} cy={y(d)} r="5">
							<title>{p.label}: {headline(p.progress)} Done</title>
						</circle>
					{/if}
				</a>
			{/each}
		</svg>
		<p class="legend"><span class="done">●</span> Done <span class="total">●</span> In scope</p>

		<table>
			<thead><tr><th>Tag</th><th>MVP progress</th></tr></thead>
			<tbody>
				{#each points as p (p.label)}
					<tr>
						<td>
							{#if p.claim}<a href={p.claim}>{p.label}</a>{:else}{p.label}{/if}
						</td>
						<td>{headline(p.progress)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<p>No progress to show yet.</p>
	{/if}
</main>

<style>
	svg {
		width: 100%;
		height: auto;
	}
	.axis {
		stroke: var(--border-strong);
	}
	.tick {
		font-size: 12px;
		fill: var(--text-muted);
	}
	polyline {
		fill: none;
		stroke-width: 2;
	}
	polyline.done,
	circle.done {
		stroke: var(--accent);
	}
	circle.done,
	.legend .done {
		fill: var(--accent);
		color: var(--accent);
	}
	polyline.total {
		stroke: var(--text-subtle);
		stroke-dasharray: 4 4;
	}
	circle.total,
	.legend .total {
		fill: var(--text-subtle);
		color: var(--text-subtle);
	}
</style>
