<script lang="ts" module>
	import type { Visual as VisualData } from './glance.ts';

	/** A figure under the head: a big value, its label, and a note or a small visual. */
	export type Figure = { label: string; figure: string; note?: string; visual?: VisualData };
	/** Something the line lacks, said plainly: what (`label`), why (`text`), and where to look. */
	export type Gap = { label: string; text: string; href?: string };
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { Section } from './claim.ts';
	import type { Line } from './lines.ts';
	import Visual from './Visual.svelte';

	// The line-page template (grilling decision 22, prototype AT): summary and figures, the main visual, the gaps, then
	// the claim's own evidence links and where the data comes from. Each line's route fills it (docs/pipeline.md).
	let {
		line,
		section,
		lede,
		summary,
		figures,
		children,
		gaps,
		source
	}: {
		line: Line;
		section: Section | null;
		lede: string;
		summary: Snippet;
		figures: Figure[];
		/** The main visual, and any detail it opens into. */
		children: Snippet;
		gaps: Gap[];
		source: { text: string; href: string; label: string };
	} = $props();
	const num = $derived(line.n === null ? '··' : String(line.n).padStart(2, '0'));

	/** A link to an element inside collapsed `<details>` opens them, so a heat cell or a gap opens its story. */
	// The router's state, not `hashchange`: SvelteKit follows a same-page hash link with pushState, which fires none.
	$effect(() => {
		const id = decodeURIComponent(page.url.hash.slice(1));
		const target = id && document.getElementById(id);
		if (!target) return;
		for (let el = target.closest('details'); el; el = el.parentElement?.closest('details') ?? null)
			el.open = true;
		target.scrollIntoView();
	});
</script>

<p class="crumbs"><a href={resolve('/')}>Lines</a> / {num} · {line.title}</p>

<header class="head">
	<div>
		<span class="label">Line {num}</span>
		<h1>{line.title}</h1>
		<p class="muted">{lede}</p>
	</div>
	<section class="summary" aria-label="Summary">
		<span class="label">Summary</span>
		{@render summary()}
	</section>
</header>

{#if figures.length}
	<div class="figures">
		{#each figures as figure (figure.label)}
			<div class="figure">
				<span class="label">{figure.label}</span>
				<b>{figure.figure}</b>
				{#if figure.visual}<Visual visual={figure.visual} />{/if}
				{#if figure.note}<span class="muted note">{figure.note}</span>{/if}
			</div>
		{/each}
	</div>
{/if}

{@render children()}

<section class="block">
	<h2>Gaps <span class="pill" class:gap={gaps.length}>{gaps.length}</span></h2>
	{#if gaps.length}
		<ul class="gaps">
			{#each gaps as gap (gap.label)}
				<li>
					{#if gap.href}<a href={gap.href}><code>{gap.label}</code></a>{:else}<code>
							{gap.label}
						</code>{/if}
					<span class="muted">{gap.text}</span>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">None.</p>
	{/if}
</section>

<section class="block">
	<h2>Evidence the claim links</h2>
	{#if section}
		<ul class="evidence">
			{#each section.links as link, i (i)}
				<li><a href={link.href}>{link.text}</a></li>
			{:else}
				<li class="warn">The claim's <code>## {line.claimHeading}</code> section links nothing.</li>
			{/each}
		</ul>
	{:else}
		<p class="warn">
			The claim has no <code>## {line.claimHeading}</code> section, so this line has no evidence the staff
			can reach.
		</p>
	{/if}
</section>

<p class="source">
	<span>{source.text}</span>
	<a class="pill" href={source.href}>{source.label} ↗</a>
</p>

<style>
	.crumbs {
		font: 12px var(--font-mono);
		color: var(--text-subtle);
		margin: 20px 0 0;
	}
	.crumbs a {
		text-decoration: none;
	}
	.head {
		display: grid;
		grid-template-columns: 1.3fr 1fr;
		gap: 32px;
		align-items: end;
		padding: 12px 0 28px;
	}
	.head h1 {
		font-size: 38px;
		letter-spacing: -0.03em;
		margin: 6px 0 12px;
		line-height: 1.1;
	}
	.head p {
		margin: 0;
	}
	.muted {
		color: var(--text-muted);
	}
	.summary {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 14px;
		padding: 18px 20px;
	}
	.summary :global(ul) {
		margin: 8px 0 0;
		padding-left: 18px;
		color: var(--text-muted);
	}
	.summary :global(li) {
		margin: 4px 0;
	}
	.summary :global(b) {
		color: var(--text);
	}
	.figures {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: 12px;
		margin-bottom: 28px;
	}
	.figure {
		display: grid;
		gap: 8px;
		align-content: start;
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 16px;
		background: var(--surface);
	}
	.figure b {
		font-size: 28px;
		letter-spacing: -0.02em;
	}
	.note {
		font: 12px var(--font-mono);
	}
	.block {
		margin-top: 32px;
	}
	.block h2 {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 20px;
	}
	.gaps,
	.evidence {
		padding-left: 18px;
	}
	.gaps li,
	.evidence li {
		margin: 6px 0;
		overflow-wrap: anywhere;
	}
	.warn {
		color: var(--warn);
	}
	.source {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		margin: 32px 0 0;
		padding: 16px 20px;
		border: 1px dashed var(--border-strong);
		border-radius: 12px;
		font: 13px var(--font-mono);
		color: var(--text-muted);
	}
	@media (max-width: 900px) {
		.head {
			grid-template-columns: 1fr;
			gap: 20px;
		}
		.head h1 {
			font-size: 30px;
		}
	}
</style>
