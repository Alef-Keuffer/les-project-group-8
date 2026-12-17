<script lang="ts">
	import { resolve } from '$app/paths';
	import Visual from '#lib/Visual.svelte';

	let { data } = $props();
	const source = $derived(
		data.path && `https://github.com/${data.repo}/blob/${data.target}/${data.path}`
	);
	const num = (n: number | null) => (n === null ? '··' : String(n).padStart(2, '0'));
</script>

<svelte:head>
	<title>PoolWithFriends: {data.ref}</title>
</svelte:head>

<div class="strip">
	<div>
		<span class="label">{data.iteration ? `Iteration ${data.iteration}` : data.ref}</span>
		<h1>PoolWithFriends, line by line</h1>
		<p class="muted">
			{#if source}
				Each line of the grading sheet, with the evidence its section of
				<a href={source}><code>CLAIM.md</code></a> links at <code>{data.target}</code>.
			{:else}
				No claim on <code>{data.ref}</code>, so no line has evidence yet.
			{/if}
		</p>
	</div>
	<img src="badge.svg" alt="MVP progress" />
</div>

<div class="ledger" id="lines">
	{#each data.rows as { line, section, glance } (line.key)}
		<details id={line.key}>
			<summary>
				<span class="num">{num(line.n)}</span>
				<span class="t">{line.title}</span>
				<span class="s">{glance.sentence}</span>
				<span class="mini">
					<span class="fig"><b>{glance.figure}</b> <span class="label">{glance.label}</span></span>
					<Visual visual={glance.visual} />
				</span>
				<span class="chev" aria-hidden="true">›</span>
			</summary>
			<div class="body">
				{#if section}
					{@html section.html}
					{#each section.views as view (view.title)}
						<details class="view">
							<summary>See the generated view: {view.title}</summary>
							{@html view.html}
						</details>
					{/each}
				{:else}
					<p class="gap">
						The claim has no <code>## {line.claimHeading}</code> section, so this line has no evidence
						the staff can reach.
					</p>
				{/if}
				{#if line.pages.length}
					<p class="more">
						{#each line.pages as page (page.route)}
							<a href={resolve(page.route)}>{page.label} →</a>
						{/each}
					</p>
				{/if}
			</div>
		</details>
	{/each}
</div>

{#if data.unmatched.length}
	<section class="unmatched">
		<h2>Claim sections that match no line</h2>
		<p class="gap">
			These headings are not lines of the grading sheet, so no line above shows their links.
		</p>
		{#each data.unmatched as section (section.id)}
			<h3>{section.title}</h3>
			{@html section.html}
		{/each}
	</section>
{/if}

<p class="files muted">
	Also published as files: the <a href="views.md">generated views</a>, their
	<a href="traceability.json">data</a>{#each data.extra as name (name)},
		<a href={name}><code>{name}</code></a>{/each}.
</p>

<style>
	.strip {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 12px 24px;
		padding: 24px 0;
	}
	.strip h1 {
		font-size: 28px;
		letter-spacing: -0.02em;
		margin: 6px 0 4px;
	}
	.strip p {
		margin: 0;
	}
	.muted {
		color: var(--text-muted);
	}
	.ledger {
		border: 1px solid var(--border);
		border-radius: 14px;
		overflow: hidden;
		background: var(--surface);
	}
	.ledger > details + details {
		border-top: 1px solid var(--border);
	}
	.ledger > details > summary {
		display: grid;
		grid-template-columns: 28px 190px 1fr 200px 16px;
		gap: 16px;
		align-items: center;
		padding: 14px 20px;
		list-style: none;
	}
	.ledger > details > summary::-webkit-details-marker {
		display: none;
	}
	.ledger > details > summary:hover {
		background: var(--surface-hover);
	}
	.ledger > details > summary:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.num {
		font: 600 11px var(--font-mono);
		color: var(--text-subtle);
	}
	.t {
		font-weight: 600;
	}
	.s {
		color: var(--text-muted);
		font-size: 14px;
		/* A long claim sentence stays a glance; the open row shows it whole. */
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}
	.mini {
		display: grid;
		gap: 6px;
		min-width: 0;
	}
	.fig b {
		font-size: 18px;
		color: var(--text);
	}
	.chev {
		color: var(--text-subtle);
		transition: transform 0.15s;
	}
	details[open] > summary .chev {
		transform: rotate(90deg);
	}
	.body {
		padding: 0 20px 20px 64px;
		overflow-wrap: anywhere;
	}
	.body :global(p:first-child) {
		margin-top: 0;
	}
	.view > summary {
		font-weight: 600;
		margin: 8px 0;
	}
	.more {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 20px;
		font: 500 13px var(--font-mono);
	}
	.gap {
		color: var(--warn);
	}
	.unmatched {
		margin-top: 32px;
	}
	.files {
		margin-top: 32px;
		font-size: 13px;
	}
	@media (max-width: 820px) {
		.ledger > details > summary {
			grid-template-columns: 24px 1fr auto 16px;
			gap: 6px 12px;
			padding: 14px 16px;
		}
		.s {
			grid-column: 2 / -1;
			grid-row: 2;
		}
		.mini {
			grid-column: 2 / -1;
			grid-row: 3;
			grid-template-columns: auto 1fr;
			align-items: center;
			gap: 12px;
		}
		.chev {
			grid-column: 4;
			grid-row: 1;
		}
		.body {
			padding: 0 16px 16px 52px;
		}
	}
</style>
