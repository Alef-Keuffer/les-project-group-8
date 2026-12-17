<script lang="ts">
	import { resolve } from '$app/paths';
	import LinePage, { type Figure, type Gap } from '#lib/LinePage.svelte';

	let { data } = $props();
	const doc = $derived(data.critique?.doc ?? null);
	const section = (title: RegExp) => doc?.sections.find((s) => title.test(s.title)) ?? null;
	const decision = $derived(section(/key human decision/i));
	const miss = $derived(section(/concrete miss/i));
	/** The change that fixed the miss: a commit or a pull request. */
	const linked = $derived(!!miss && /href="[^"]*\/(commit|pull)\//.test(miss.html));
	const page = (path: string) => resolve('/docs/[...path]', { path: path.replace(/\.md$/, '') });
	const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

	const decisions = $derived(data.entries.filter((e) => e.decision).length);
	const misses = $derived(data.entries.filter((e) => e.miss).length);

	const figures: Figure[] = $derived([
		{ label: 'Raw entries', figure: String(data.entries.length), note: 'one per working session' },
		{
			label: 'Human decisions',
			figure: String(decisions),
			note: 'entries that record a decision the team made itself'
		},
		{
			label: 'Misses',
			figure: String(misses),
			note: 'entries that record where the AI was wrong'
		}
	]);

	const gaps: Gap[] = $derived([
		...(data.critique
			? []
			: [
					{
						label: 'iNN.d010-ai-critique.md',
						text: "The claim's AI critique section links no disclosure with a page here."
					}
				]),
		...(doc && !doc.summary
			? [{ label: 'Summary', text: 'The disclosure does not open with a Summary section.' }]
			: []),
		...(doc && !decision
			? [{ label: 'Key human decision', text: 'The disclosure has no such section.' }]
			: []),
		...(doc && !miss
			? [{ label: 'A concrete miss', text: 'The disclosure has no such section.' }]
			: []),
		...(miss && !linked
			? [{ label: 'A concrete miss', text: 'It links no commit or pull request that fixed it.' }]
			: []),
		...(data.entries.length
			? []
			: [{ label: 'ai-log/', text: "The claim's iteration has no raw AI-log entries." }])
	]);
</script>

<svelte:head>
	<title>AI critique: {data.ref}</title>
</svelte:head>

<LinePage
	line={data.line}
	section={data.section}
	lede="How the group used AI this iteration: its own disclosure, and every raw session entry it was drafted from."
	{figures}
	{gaps}
	source={{
		text: `Read from ${data.critique?.path ?? 'the claim'} and its iteration's ai-log/ at ${data.target}.`,
		href: `https://github.com/${data.repo}/tree/${data.target}/${data.claim?.replace(/CLAIM\.md$/, 'ai-log') ?? 'docs'}`,
		label: 'Raw entries on GitHub'
	}}
>
	{#snippet summary()}
		{#if doc?.summary}
			<div class="prose">{@html doc.summary}</div>
		{:else}
			<ul>
				<li>
					<b>{count(data.entries.length, 'raw entry', 'raw entries')}</b>, listed below in order.
				</li>
				<li><b>{decisions}</b> record a decision the team made itself; <b>{misses}</b> a miss.</li>
				{#if data.critique}
					<li>
						The group's disclosure: <a href={page(data.critique.path)}>{doc?.title}</a>.
					</li>
				{/if}
			</ul>
		{/if}
	{/snippet}

	{#if data.critique}
		<div class="pair">
			{#each [{ name: 'Key human decision', part: decision }, { name: 'A concrete miss', part: miss }] as { name, part } (name)}
				<section class="card" aria-label={name}>
					<span class="label">{name}</span>
					{#if part}
						<div class="prose">{@html part.html}</div>
						<a class="more" href="{page(data.critique.path)}#{part.id}">In the disclosure ↗</a>
					{:else}
						<p><span class="pill gap">gap</span> The disclosure has no such section.</p>
					{/if}
				</section>
			{/each}
		</div>
	{/if}

	<section aria-labelledby="timeline">
		<div class="section-h">
			<h2 id="timeline">AI-log timeline</h2>
			<span class="muted">Each entry opens as a page.</span>
		</div>
		{#if data.entries.length}
			<ol class="timeline">
				{#each data.entries as entry (entry.path)}
					<li>
						<time class="when">{entry.when}</time>
						<a class="t" href={page(entry.path)}>{entry.title}</a>
						<span class="muted who">{entry.who ?? ''}</span>
						<span class="tags">
							{#if entry.decision}<span class="pill ok">decision</span>{/if}
							{#if entry.miss}<span class="pill gap">miss</span>{/if}
						</span>
					</li>
				{/each}
			</ol>
		{:else}
			<p><span class="pill gap">gap</span> No raw entries for this iteration.</p>
		{/if}
	</section>
</LinePage>

<style>
	.muted {
		color: var(--text-muted);
	}
	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
		margin-bottom: 32px;
	}
	.card {
		display: grid;
		align-content: start;
		gap: 8px;
		border: 1px solid var(--border);
		border-radius: 14px;
		padding: 18px 20px;
		background: var(--surface);
		overflow-wrap: anywhere;
	}
	.prose :global(p) {
		margin: 0 0 8px;
	}
	.prose :global(ul) {
		margin: 0 0 8px;
		padding-left: 18px;
	}
	.more {
		font: 12px var(--font-mono);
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
	.timeline {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		overflow: hidden;
	}
	.timeline li {
		display: grid;
		grid-template-columns: 150px 1fr auto auto;
		gap: 12px;
		align-items: center;
		padding: 8px 16px;
	}
	.timeline li + li {
		border-top: 1px solid var(--border);
	}
	.when,
	.who {
		font: 12px var(--font-mono);
	}
	.when {
		color: var(--text-subtle);
	}
	.t {
		font-weight: 600;
		text-decoration: none;
	}
	.tags {
		display: flex;
		gap: 6px;
	}
	@media (max-width: 900px) {
		.pair {
			grid-template-columns: 1fr;
		}
	}
	@media (max-width: 640px) {
		.timeline li {
			grid-template-columns: 1fr auto;
			gap: 2px 12px;
		}
		.when {
			grid-column: 1 / -1;
		}
		.who {
			display: none;
		}
	}
</style>
