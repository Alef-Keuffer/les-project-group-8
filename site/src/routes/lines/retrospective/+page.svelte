<script lang="ts">
	import LinePage, { type Figure, type Gap } from '#lib/LinePage.svelte';
	import type { Action } from '#lib/retro.ts';

	let { data } = $props();
	const actions = $derived(data.actions);
	const anchor = (id: string) => id.toLowerCase();
	/** The fields a "Do differently" row should record that this action lacks. */
	const missing = (a: Action) =>
		[
			['Problem', a.problem],
			['Evidence', a.evidence],
			['Owner', a.owner]
		]
			.filter(([, value]) => !value)
			.map(([field]) => field as string);
	const rated = $derived(actions.filter((a) => a.outcome));
	const complete = $derived(actions.filter((a) => !missing(a).length));
	/** The previous iteration's actions, which the latest retrospective rates. */
	const unrated = $derived(
		actions.filter((a) => !a.outcome && data.latest !== null && a.iteration === data.latest - 1)
	);
	const iterations = $derived([...new Set(actions.map((a) => a.iteration))]);
	const compareLabel = (href: string) =>
		href.split('/compare/')[1].replace(/\b[0-9a-f]{40}\b/, (sha) => sha.slice(0, 7));
	const fieldList = (fields: string[]) =>
		fields.length > 1 ? `${fields.slice(0, -1).join(', ')} and ${fields.at(-1)}` : fields[0];

	const figures: Figure[] = $derived([
		{
			label: 'Actions',
			figure: String(actions.length),
			note: iterations.length
				? `from iteration${iterations.length > 1 ? 's' : ''} ${iterations.join(', ')}`
				: 'none yet'
		},
		{
			label: 'Rated',
			figure: `${rated.length}/${actions.length}`,
			visual: { kind: 'meter', ratio: actions.length ? rated.length / actions.length : 0 },
			note: 'rated Done, Partly or Not done by the next retrospective'
		},
		{
			label: 'Fully recorded',
			figure: `${complete.length}/${actions.length}`,
			note: 'actions with a problem, its evidence and an owner'
		}
	]);
	const gaps: Gap[] = $derived([
		...actions
			.filter((a) => missing(a).length)
			.map((a) => ({
				label: a.id,
				text: `${fieldList(missing(a))} not recorded in iteration ${a.iteration}'s retrospective.`,
				href: `#${anchor(a.id)}`
			})),
		...unrated.map((a) => ({
			label: `${a.id} outcome`,
			text: `Not rated yet in iteration ${data.latest}'s retrospective.`,
			href: `#${anchor(a.id)}`
		})),
		...(data.latest !== null && data.next?.iteration !== data.latest
			? [
					{
						label: 'Next action',
						text: `Iteration ${data.latest}'s retrospective names no next action yet.`
					}
				]
			: [])
	]);
</script>

<svelte:head>
	<title>Sprint Retrospective: {data.ref}</title>
</svelte:head>

<LinePage
	line={data.line}
	section={data.section}
	lede="Each retrospective's Do-differently actions, with the problem, evidence and owner behind each, and how the next retrospective rated it against the compare."
	{figures}
	{gaps}
	source={{
		text: `Parsed from docs/iterations/*/i0N.d009-retrospective.md at ${data.target}.`,
		href: `https://github.com/${data.repo}/blob/${data.target}/docs/templates/retrospective.md`,
		label: 'Retrospective format'
	}}
>
	{#snippet summary()}
		<ul>
			{#if data.next}
				<li>
					<b>Next action</b> (iteration {data.next.iteration}): {@html data.next.text}
				</li>
			{:else}
				<li class="warn">No retrospective names a next action yet.</li>
			{/if}
			<li>
				<b>{rated.length} of {actions.length}</b> actions rated by the next retrospective.
			</li>
			<li>
				<b>
					{actions.length - complete.length}
					{actions.length - complete.length === 1 ? 'action lacks' : 'actions lack'}
				</b> a recorded problem, evidence or owner, shown as gaps.
			</li>
		</ul>
	{/snippet}

	<section aria-labelledby="chain">
		<div class="section-h">
			<h2 id="chain">The chain</h2>
			<span class="muted">An action, then its rating in the next iteration and the compare.</span>
		</div>
		{#each iterations as iteration (iteration)}
			<h3 class="label">Iteration {iteration}</h3>
			<div class="chain">
				{#each actions.filter((a) => a.iteration === iteration) as action (action.id)}
					<article id={anchor(action.id)}>
						<header>
							<a class="id" href={action.source}><code>{action.id}</code></a>
							<span class="t">{@html action.action}</span>
							{#if action.outcome}
								<a
									class="pill"
									class:ok={action.outcome.status === 'Done'}
									class:gap={action.outcome.status === 'Not done'}
									href={action.outcome.href}
								>
									{action.outcome.status}
								</a>
							{:else}
								<span class="pill">not rated</span>
							{/if}
						</header>
						{#each action.carriedFrom as old (old)}
							<p class="carried">
								Carried forward from <a href="#{anchor(old)}"><code>{old}</code></a>.
							</p>
						{/each}
						<dl>
							{#each [['Problem', action.problem], ['Evidence', action.evidence], ['Owner', action.owner]] as [field, value] (field)}
								<dt>{field}</dt>
								<dd>
									{#if value}{@html value}{:else}<span class="pill gap">not recorded</span>{/if}
								</dd>
							{/each}
							{#if action.outcome?.evidence}
								<dt>Rated on</dt>
								<dd>{@html action.outcome.evidence}</dd>
							{/if}
							<dt>Change</dt>
							<dd>
								{#if action.compare}
									<a href={action.compare}><code>{compareLabel(action.compare)}</code></a>
								{:else}
									<span class="muted">Shows in the next iteration's compare.</span>
								{/if}
							</dd>
						</dl>
					</article>
				{/each}
			</div>
		{:else}
			<p class="muted">No retrospective on this version names an action yet.</p>
		{/each}
	</section>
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
	h3.label {
		margin: 20px 0 8px;
	}
	.chain {
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		overflow: hidden;
	}
	article {
		padding: 12px 16px;
		scroll-margin-top: 80px;
	}
	article + article {
		border-top: 1px solid var(--border);
	}
	article:target {
		background: var(--surface-hover);
	}
	header {
		display: grid;
		grid-template-columns: 72px 1fr auto;
		gap: 12px;
		align-items: baseline;
	}
	.id {
		font: 600 12px var(--font-mono);
	}
	.t {
		font-weight: 600;
	}
	.carried {
		margin: 6px 0 0 84px;
		font-size: 13px;
		color: var(--text-muted);
	}
	dl {
		display: grid;
		grid-template-columns: 72px 1fr;
		gap: 6px 12px;
		margin: 10px 0 0 84px;
		font-size: 13px;
	}
	dt {
		font: 11px var(--font-mono);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-subtle);
		padding-top: 2px;
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	@media (max-width: 640px) {
		header {
			grid-template-columns: 1fr auto;
		}
		.t {
			grid-column: 1 / -1;
			grid-row: 2;
		}
		.carried,
		dl {
			margin-left: 0;
		}
	}
</style>
