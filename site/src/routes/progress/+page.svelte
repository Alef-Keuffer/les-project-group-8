<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { headline, type Published } from '#lib/burnup.ts';
	import { siteRoot, versions } from '#lib/claim.ts';

	let { data } = $props();
	type Point = { label: string; claim: string | undefined; done: number | null; total: number };

	const order = (label: string) => Number(/^iter-(\d+)$/.exec(label)?.[1] ?? Infinity);
	const point = (label: string, claim: string | undefined, progress: Published): Point => ({
		label,
		claim,
		done: progress.available ? progress.overall.done : null, // an Unknown story would deflate it
		total: progress.overall.total
	});

	// From iter-4 on, each published tag's own traceability.json, read at view time like the version switcher,
	// so a frozen /iter-N/ still shows later tags.
	let published: Point[] = $state([]);
	onMount(async () => {
		const root = siteRoot(resolve('/').replace(/\/$/, ''));
		try {
			const dirs = versions(await (await fetch(`${root}/versions.json`)).json())
				.map((v) => v.dir)
				.filter((dir) => dir.startsWith('iter-') && dir !== data.ref);
			const loaded = await Promise.all(
				dirs.map(async (dir) => {
					const response = await fetch(`${root}/${dir}/traceability.json`);
					if (!response.ok) return [];
					const n = order(dir);
					const claim = `https://github.com/${data.repo}/blob/${dir}/docs/iterations/${n}/CLAIM.md`;
					return [point(dir, claim, (await response.json()).progress)];
				})
			);
			published = loaded.flat();
		} catch {
			// Offline or not published yet: the chart shows the frozen tags and this version.
		}
	});

	const points: Point[] = $derived(
		[
			...data.frozen,
			...published,
			...(data.progress ? [point(data.ref, data.claim, data.progress)] : [])
		].sort((a, b) => order(a.label) - order(b.label))
	);

	const width = 640;
	const height = 260;
	const pad = { top: 16, right: 16, bottom: 32, left: 40 };
	const top = $derived(Math.max(1, ...points.map((p) => p.total)));
	const x = (i: number) =>
		pad.left + (points.length < 2 ? 0.5 : i / (points.length - 1)) * (width - pad.left - pad.right);
	const y = (v: number) => height - pad.bottom - (v / top) * (height - pad.top - pad.bottom);
	const line = (key: 'done' | 'total') =>
		points.flatMap((p, i) => (p[key] === null ? [] : [`${x(i)},${y(p[key])}`])).join(' ');
</script>

<svelte:head>
	<title>MVP progress: {data.ref}</title>
</svelte:head>

<main>
	<h1>MVP progress: {headline(data.progress)}</h1>
	<p>
		Stories Done out of the stories in the MVP's scope, per tag. The in-scope line is the
		denominator: when it rises, the scope grew; Done did not go back. Iterations 0 to 3 are read
		from each tag's user-stories document; each point links its tag's claim.
	</p>

	{#if points.length}
		<svg viewBox="0 0 {width} {height}" role="img" aria-labelledby="burnup-title">
			<title id="burnup-title">MVP burn-up: stories Done and stories in scope, per tag</title>
			<line class="axis" x1={pad.left} y1={y(0)} x2={width - pad.right} y2={y(0)} />
			<text class="tick" x={pad.left - 6} y={y(0)} text-anchor="end">0</text>
			<text class="tick" x={pad.left - 6} y={y(top)} text-anchor="end">{top}</text>
			<polyline class="total" points={line('total')} />
			<polyline class="done" points={line('done')} />
			{#each points as p, i (p.label)}
				<text class="tick" x={x(i)} y={height - 8} text-anchor="middle">{p.label}</text>
				<a href={p.claim}>
					<circle class="total" cx={x(i)} cy={y(p.total)} r="5">
						<title>{p.label}: {p.total} stories in scope</title>
					</circle>
					{#if p.done !== null}
						<circle class="done" cx={x(i)} cy={y(p.done)} r="5">
							<title>{p.label}: {p.done} of {p.total} stories Done</title>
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
						<td>
							{p.done === null
								? `not available, of ${p.total} stories`
								: `${p.done} of ${p.total} stories`}
						</td>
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
		stroke: #d1d9e0;
	}
	.tick {
		font-size: 12px;
		fill: #59636e;
	}
	polyline {
		fill: none;
		stroke-width: 2;
	}
	polyline.done,
	circle.done {
		stroke: #0969da;
	}
	circle.done,
	.legend .done {
		fill: #0969da;
		color: #0969da;
	}
	polyline.total {
		stroke: #8c959f;
		stroke-dasharray: 4 4;
	}
	circle.total,
	.legend .total {
		fill: #8c959f;
		color: #8c959f;
	}
</style>
