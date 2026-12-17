<script lang="ts">
	import { resolve } from '$app/paths';
	import LinePage, { type Figure, type Gap } from '#lib/LinePage.svelte';

	let { data } = $props();
	// The template's fields (docs/templates/product-vision-board.md); a board without one has a gap.
	const FIELDS = ['Vision', 'Target group', 'Needs', 'Product', 'Business goals'];
	const page = (route: string) => `${resolve('/')}${route}`;
	const vision = $derived(data.vision);
	const outcomes = $derived(data.mvp?.outcomes ?? null);
	const filled = $derived(
		FIELDS.filter((f) => vision?.fields.some((v) => v.title.toLowerCase() === f.toLowerCase()))
	);
	const superseded = $derived(data.adrs.filter((a) => a.supersededBy !== null));
	const adrOf = (n: number) => data.adrs.find((a) => a.n === n);
	const num = (n: number) => String(n).padStart(4, '0');

	const figures: Figure[] = $derived([
		{
			label: 'Board fields',
			figure: `${filled.length}/${FIELDS.length}`,
			visual: { kind: 'meter', ratio: filled.length / FIELDS.length },
			note: 'of the Product Vision Board template'
		},
		{
			label: 'MVP outcomes',
			figure: outcomes ? String(outcomes.count) : '–',
			note: 'what a user can do in the MVP'
		},
		{
			label: 'Decisions',
			figure: String(data.adrs.length),
			note: `ADRs, ${superseded.length} superseded wholly or in part`
		}
	]);
	const gaps: Gap[] = $derived([
		...(vision
			? FIELDS.filter((f) => !filled.includes(f)).map((f) => ({
					label: f,
					text: 'The vision board has no such field.',
					href: page(vision.route)
				}))
			: [
					{ label: 'Vision', text: "The claim's Product Vision section links no vision document." }
				]),
		...(vision && !vision.nonGoals
			? [
					{
						label: 'Non-goals',
						text: 'The vision document states no non-goals.',
						href: page(vision.route)
					}
				]
			: []),
		...(!data.mvp
			? [{ label: 'MVP', text: "The claim's Product Vision section links no MVP document." }]
			: !outcomes
				? [
						{
							label: 'MVP outcomes',
							text: 'The MVP document has no outcomes list.',
							href: page(data.mvp.route)
						}
					]
				: [])
	]);
</script>

<svelte:head>
	<title>Product Vision: {data.ref}</title>
</svelte:head>

<LinePage
	line={data.line}
	section={data.section}
	lede="Why the product exists and for whom, what it will not do, what the MVP lets a user do, and every decision taken on the way."
	{figures}
	{gaps}
	source={{
		text: `Read from ${[data.vision?.path, data.mvp?.path, 'docs/adr/'].filter(Boolean).join(', ')} at ${data.target}.`,
		href: `https://github.com/${data.repo}/tree/${data.target}/docs/adr`,
		label: 'ADRs on GitHub'
	}}
>
	{#snippet summary()}
		<ul>
			<li>
				<b>{filled.length} of {FIELDS.length}</b> board fields filled{#if vision}, in
					<a href={page(vision.route)}>the vision</a>{/if}.
			</li>
			<li>
				<b>{outcomes ? outcomes.count : 'No'} MVP outcomes</b>{#if data.mvp}, in
					<a href={page(data.mvp.route)}>the MVP</a>{/if}.
			</li>
			<li>
				<b>{data.adrs.length} decisions</b> recorded, {superseded.length} superseded.
			</li>
		</ul>
	{/snippet}

	{#if vision}
		<section class="part" aria-labelledby="board">
			<div class="section-h">
				<h2 id="board">Product Vision Board</h2>
				<a href={page(vision.route)}>Open the vision →</a>
			</div>
			<div class="board">
				{#each vision.fields as field (field.title)}
					<div class="field">
						<span class="label">{field.title}</span>
						{@html field.html}
					</div>
				{/each}
			</div>
		</section>
		{#if vision.nonGoals}
			<section class="part" aria-labelledby="non-goals">
				<h2 id="non-goals">Non-goals</h2>
				<div class="field">{@html vision.nonGoals}</div>
			</section>
		{/if}
	{/if}

	{#if data.mvp && outcomes}
		<section class="part" aria-labelledby="outcomes">
			<div class="section-h">
				<h2 id="outcomes">MVP outcomes</h2>
				<a href={page(data.mvp.route)}>Open the MVP →</a>
			</div>
			<div class="field">{@html outcomes.html}</div>
		</section>
	{/if}

	<section class="part" aria-labelledby="adrs">
		<h2 id="adrs">Decisions</h2>
		<ol class="adrs">
			{#each data.adrs as record (record.path)}
				{@const by = record.supersededBy === null ? null : adrOf(record.supersededBy)}
				<li class:old={by}>
					<code>{num(record.n)}</code>
					<a href={page(record.route)}>{record.title}</a>
					{#if record.supersededBy !== null}
						<span class="pill gap">
							{record.status.replace(/ by ADR.*$/i, '')} by
							{#if by}<a href={page(by.route)}>ADR {num(by.n)}</a>{:else}ADR {num(
									record.supersededBy
								)}{/if}
						</span>
					{:else}
						<span class="pill" class:ok={record.status === 'accepted'}>{record.status}</span>
					{/if}
				</li>
			{/each}
		</ol>
	</section>
</LinePage>

<style>
	.part {
		margin-top: 28px;
	}
	.part h2 {
		font-size: 20px;
		margin: 0 0 12px;
	}
	.section-h {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 4px 16px;
	}
	.section-h a {
		font: 12px var(--font-mono);
	}
	.board {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: 10px;
	}
	.field {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 14px 16px;
		font-size: 14px;
		overflow-wrap: anywhere;
	}
	.field :global(ul),
	.field :global(ol) {
		margin: 8px 0 0;
		padding-left: 18px;
	}
	.field :global(li) {
		margin: 4px 0;
	}
	.field :global(p) {
		margin: 8px 0 0;
	}
	.adrs {
		list-style: none;
		padding: 0;
		margin: 0;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		overflow: hidden;
	}
	.adrs li {
		display: grid;
		grid-template-columns: 48px 1fr auto;
		gap: 12px;
		align-items: center;
		padding: 10px 16px;
	}
	.adrs li + li {
		border-top: 1px solid var(--border);
	}
	.adrs code {
		font: 600 12px var(--font-mono);
		color: var(--text-subtle);
	}
	.old > a {
		color: var(--text-muted);
	}
	@media (max-width: 640px) {
		.adrs li {
			grid-template-columns: 40px 1fr;
			padding: 10px 12px;
		}
		.adrs .pill {
			grid-column: 2;
			justify-self: start;
		}
	}
</style>
