<script lang="ts">
	import { resolve } from '$app/paths';
	import LinePage, { type Figure, type Gap } from '#lib/LinePage.svelte';

	let { data } = $props();
	const blob = (file: string) => `https://github.com/${data.repo}/blob/${data.target}/${file}`;
	const date = (iso: string) => iso.slice(0, 10);
	const staging = $derived(data.rules?.staging ?? null);
	const required = $derived(new Set(staging?.checks.map((c) => c.context) ?? []));
	// main's checks, only when they differ from staging's.
	const mainOnly = $derived(
		data.rules && data.rules.main.checks.map((c) => c.context).join() !== [...required].join()
			? data.rules.main
			: null
	);
	const runs = $derived(data.workflows.flatMap((w) => w.runs ?? []));
	const passed = $derived(runs.filter((r) => r.conclusion === 'success').length);
	// A run that ended red; skipped and cancelled runs are neither.
	const red = (c: string | null) => c === 'failure' || c === 'timed_out';

	const figures: Figure[] = $derived([
		{ label: 'Workflows', figure: String(data.workflows.length), note: 'in .github/workflows/' },
		...(staging
			? [
					{
						label: 'Required checks',
						figure: String(staging.checks.length),
						visual: { kind: 'chips' as const, items: [...required] },
						note: `plus ${staging.approvals} approval`
					}
				]
			: []),
		...(data.snapshot && runs.length
			? [
					{
						label: 'Runs passed',
						figure: `${passed}/${runs.length}`,
						visual: { kind: 'meter' as const, ratio: passed / runs.length },
						note: `on staging and main since ${data.snapshot.since ? date(data.snapshot.since) : 'the start'}`
					}
				]
			: [])
	]);
	const gaps: Gap[] = $derived([
		...(!data.snapshot
			? [
					{
						label: 'snapshot.json',
						text: 'Not taken for this build, so no runs or required checks are shown.'
					}
				]
			: Object.entries(data.snapshot.errors)
					.filter(([part]) => part === 'runs' || part === 'rules')
					.map(([part, reason]) => ({
						label: `snapshot: ${part}`,
						text: `Could not be read from GitHub: ${reason}`
					}))),
		...(staging?.checks ?? [])
			.filter((c) => !c.workflows.length)
			.map((c) => ({
				label: `check: ${c.context}`,
				text: 'Required, but no workflow has a job of that name, so it can never pass.'
			})),
		...data.workflows
			.filter((w) => red(w.runs?.[0]?.conclusion ?? null))
			.map((w) => ({
				label: w.name,
				text: `Its latest run, on ${w.runs![0].branch}, ended ${w.runs![0].conclusion}.`,
				href: w.runs![0].url
			}))
	]);
</script>

<svelte:head>
	<title>CI/CD: {data.target}</title>
</svelte:head>

<LinePage
	line={data.line}
	section={data.section}
	lede="The workflows at this build, their runs on staging and main from a GitHub snapshot frozen with it, and the required checks that stop a red build from merging."
	{figures}
	{gaps}
	source={{
		text: data.snapshot
			? `Workflows at ${data.target}; runs and rules from the snapshot taken ${data.snapshot.taken}.`
			: `Workflows at ${data.target}; no GitHub snapshot in this build.`,
		href: `https://github.com/${data.repo}/tree/${data.target}/.github/workflows`,
		label: 'Workflows at this build'
	}}
>
	{#snippet summary()}
		<ul>
			<li><b>{data.workflows.length} workflows</b> in GitHub Actions.</li>
			{#if staging}
				<li>
					A pull request merges only once <b>{staging.checks.length} required checks</b> pass and
					<b>{staging.approvals}</b>
					{staging.approvals === 1 ? 'reviewer approves' : 'reviewers approve'}.
				</li>
			{/if}
			{#if runs.length}
				<li><b>{passed} of {runs.length} runs</b> on staging and main passed.</li>
			{/if}
		</ul>
	{/snippet}

	<section aria-labelledby="checks">
		<h2 id="checks" class="h">Required checks</h2>
		{#if staging}
			<ul class="checks">
				{#each staging.checks as check (check.context)}
					<li>
						<code>{check.context}</code>
						{#each check.workflows as w (w.file)}
							<a href="#{w.file.split('/').pop()}">{w.name}</a>
						{:else}
							<span class="pill gap">no job</span>
						{/each}
					</li>
				{/each}
			</ul>
			<p class="muted note">
				On <code>staging</code>{mainOnly ? '' : ' and main'}, with {staging.approvals}
				{staging.approvals === 1 ? 'approval' : 'approvals'}.
				{#if mainOnly}
					On <code>main</code>: {mainOnly.checks.map((c) => c.context).join(', ')}.
				{/if}
				How each branch deploys: <a href={resolve('/lines/environments')}>Staging/Production</a>.
			</p>
		{:else}
			<p class="warn">The snapshot has no branch rules, so the required checks are unknown.</p>
		{/if}

		<h2 class="h">Workflows</h2>
		<div class="flows">
			{#each data.workflows as w (w.file)}
				{@const latest = w.runs?.[0]}
				<details id={w.file.split('/').pop()}>
					<summary>
						<span class="name">
							<b>{w.name}</b>
							<code class="muted">{w.file.split('/').pop()}</code>
						</span>
						<span class="trig">
							{#each w.jobs.filter((j) => required.has(j)) as job (job)}
								<span class="pill ok" title="Required check">{job}</span>
							{/each}
							{#each w.triggers as t (t)}<span class="pill">{t}</span>{/each}
						</span>
						<span class="dots" aria-label="{w.runs?.length ?? 0} runs">
							{#each (w.runs ?? []).slice(0, 12).reverse() as r (r.id)}
								<i
									class:ok={r.conclusion === 'success'}
									class:red={red(r.conclusion)}
									title="{date(r.created)} {r.branch}: {r.conclusion ?? r.status}"
								></i>
							{/each}
						</span>
						<span
							class="pill"
							class:ok={latest?.conclusion === 'success'}
							class:gap={red(latest?.conclusion ?? null)}
						>
							{latest ? (latest.conclusion ?? latest.status) : 'no runs'}
						</span>
					</summary>
					<div class="body">
						<p class="muted">
							Jobs: {w.jobs.join(', ')}.
							{#if w.branches.length}A push to {w.branches.join(' or ')} runs it.{/if}
							<a href={blob(w.file)}>Source ↗</a>
						</p>
						{#if w.runs?.length}
							<ul class="runs">
								{#each w.runs as r (r.id)}
									<li>
										<a href={r.url}>{date(r.created)}</a>
										<code>{r.branch}</code>
										<span class="muted">{r.event}</span>
										<code class="muted">{r.sha.slice(0, 7)}</code>
										<span
											class="pill"
											class:ok={r.conclusion === 'success'}
											class:gap={red(r.conclusion)}
										>
											{r.conclusion ?? r.status}
										</span>
									</li>
								{/each}
							</ul>
						{:else}
							<p class="muted">No run on staging or main in the snapshot.</p>
						{/if}
					</div>
				</details>
			{/each}
		</div>
	</section>
</LinePage>

<style>
	.muted {
		color: var(--text-muted);
	}
	.warn {
		color: var(--warn);
	}
	.h {
		font-size: 20px;
		margin: 0 0 12px;
	}
	.checks {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		padding: 0;
		margin: 0;
		list-style: none;
	}
	.checks li {
		display: flex;
		align-items: center;
		gap: 8px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface);
		padding: 8px 12px;
		font-size: 14px;
	}
	.note {
		font-size: 13px;
		margin: 12px 0 28px;
	}
	.flows {
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		overflow: hidden;
	}
	.flows > details + details {
		border-top: 1px solid var(--border);
	}
	.flows summary {
		display: grid;
		grid-template-columns: minmax(180px, 1.2fr) 1.4fr auto 90px;
		gap: 12px;
		align-items: center;
		padding: 10px 16px;
	}
	.flows summary:hover {
		background: var(--surface-hover);
	}
	.name {
		display: grid;
	}
	.name code {
		font-size: 11px;
	}
	.trig {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.dots {
		display: flex;
		gap: 3px;
	}
	.dots i {
		width: 8px;
		height: 14px;
		border-radius: 2px;
		background: var(--border-strong);
	}
	.dots i.ok {
		background: var(--accent);
	}
	.dots i.red {
		background: var(--warn);
	}
	.body {
		padding: 4px 16px 12px;
		font-size: 13px;
	}
	.runs {
		padding: 0;
		margin: 0;
		list-style: none;
	}
	.runs li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
		padding: 4px 0;
	}
	@media (max-width: 720px) {
		.flows summary {
			grid-template-columns: 1fr auto;
		}
		.trig {
			grid-column: 1 / -1;
			grid-row: 2;
		}
		.dots {
			display: none;
		}
	}
</style>
