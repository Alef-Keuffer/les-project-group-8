<script lang="ts">
	import { resolve } from '$app/paths';
	import LinePage, { type Figure, type Gap } from '#lib/LinePage.svelte';

	let { data } = $props();
	const [production, staging] = $derived(data.envs);
	const blob = (file: string) => `https://github.com/${data.repo}/blob/${data.target}/${file}`;
	const host = (url: string | null) => (url ? new URL(url).host : 'not linked');
	const date = (iso: string) => iso.slice(0, 10);

	const figures: Figure[] = $derived(
		data.envs.map((env) => ({
			label: env.key === 'production' ? 'Production' : 'Staging',
			figure: `${env.branch}`,
			note: `deploys ${host(env.url)}`
		}))
	);
	const gaps: Gap[] = $derived([
		...data.envs.flatMap((env) => [
			...(env.url
				? []
				: [{ label: `${env.key}: URL`, text: `The claim links no ${env.key} app.` }]),
			...(env.workflows.length
				? []
				: [
						{
							label: `${env.key}: frontend`,
							text: `No workflow deploys the frontend from ${env.branch}.`
						}
					]),
			...(env.services.length
				? []
				: [
						{
							label: `${env.key}: backend`,
							text: `No Render service deploys the backend from ${env.branch}.`
						}
					]),
			...(env.run && env.run.conclusion !== 'success'
				? [
						{
							label: `${env.key} deploy`,
							text: `The latest frontend deploy ended ${env.run.conclusion ?? env.run.status}.`,
							href: env.run.url
						}
					]
				: [])
		]),
		...(data.snapshot
			? Object.entries(data.snapshot.errors)
					.filter(([part]) => part === 'runs' || part === 'rules')
					.map(([part, reason]) => ({
						label: `snapshot: ${part}`,
						text: `Could not be read from GitHub: ${reason}`
					}))
			: [
					{
						label: 'snapshot.json',
						text: 'Not taken for this build, so no deploy runs or branch rules are shown.'
					}
				])
	]);
</script>

<svelte:head>
	<title>Staging/Production server: {data.target}</title>
</svelte:head>

<LinePage
	line={data.line}
	section={data.section}
	lede="Both environments, the branch each deploys from, and how a tag reaches production, read from the workflows and render.yaml at this build and from the claim's links."
	{figures}
	{gaps}
	source={{
		text: data.snapshot
			? `Workflows and render.yaml at ${data.target}; runs from the snapshot taken ${data.snapshot.taken}.`
			: `Workflows and render.yaml at ${data.target}.`,
		href: blob('render.yaml'),
		label: 'render.yaml at this build'
	}}
>
	{#snippet summary()}
		<ul>
			<li>
				<b>Production</b> runs <code>{production.branch}</code>, <b>staging</b> runs
				<code>{staging.branch}</code>.
			</li>
			<li>
				Each push deploys the frontend by GitHub Actions and the backend by Render, once its checks
				pass.
			</li>
			<li>
				A tag goes on the merge commit that promotes <code>{staging.branch}</code> into
				<code>{production.branch}</code>, so the tag is what production runs.
			</li>
		</ul>
	{/snippet}

	<section aria-labelledby="envs">
		<h2 id="envs" class="h">Environments</h2>
		<div class="envs">
			{#each data.envs as env (env.key)}
				<article class="env" id={env.key}>
					<header>
						<span class="dot" class:ok={env.run?.conclusion === 'success'}></span>
						<h3>{env.key === 'production' ? 'Production' : 'Staging'}</h3>
						{#if env.url}
							<a class="pill ok" href={env.url}>{host(env.url)} ↗</a>
						{:else}
							<span class="pill gap">not linked</span>
						{/if}
					</header>
					<dl>
						<dt>Deploys from</dt>
						<dd><code>{env.branch}</code></dd>
						<dt>Frontend</dt>
						<dd>
							{#each env.workflows as w (w.file)}
								<a href={blob(w.file)}>{w.name}</a>
							{:else}
								<span class="pill gap">no deploy workflow</span>
							{/each}
						</dd>
						<dt>Backend</dt>
						<dd>
							{#each env.services as name (name)}
								<span>Render <code>{name}</code></span>
							{:else}
								<span class="pill gap">no Render service</span>
							{/each}
						</dd>
						<dt>Last deploy</dt>
						<dd>
							{#if env.run}
								<a href={env.run.url}>{date(env.run.created)}</a>
								<span class="pill" class:ok={env.run.conclusion === 'success'}>
									{env.run.conclusion ?? env.run.status}
								</span>
							{:else}
								<span class="muted">none in the snapshot</span>
							{/if}
						</dd>
						{#if env.rules}
							<dt>Merging needs</dt>
							<dd>
								{env.rules.approvals}
								{env.rules.approvals === 1 ? 'approval' : 'approvals'} and
								<a href="{resolve('/lines/ci')}#checks">
									{env.rules.checks.length} required checks
								</a>
							</dd>
						{/if}
					</dl>
				</article>
			{/each}
		</div>

		<h2 class="h">How a tag reaches production</h2>
		<ol class="flow">
			<li>
				<b>Pull request</b> into <code>{staging.branch}</code>, merged once approved and its
				required checks pass.
			</li>
			<li><b>Staging</b> redeploys from <code>{staging.branch}</code> and is checked there.</li>
			<li>
				<b>Promotion</b>: a pull request from <code>{staging.branch}</code> into
				<code>{production.branch}</code>, merged with a merge commit.
			</li>
			<li>
				<b>Production</b> redeploys from <code>{production.branch}</code>; the
				<code>iter-N</code> tag marks that merge commit.
			</li>
		</ol>
	</section>
</LinePage>

<style>
	.muted {
		color: var(--text-muted);
	}
	.h {
		font-size: 20px;
		margin: 0 0 12px;
	}
	.envs {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
		gap: 12px;
		margin-bottom: 28px;
	}
	.env {
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		padding: 16px 20px;
	}
	.env header {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.env h3 {
		flex: 1;
		margin: 0;
		font-size: 18px;
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--border-strong);
	}
	.dot.ok {
		background: var(--accent);
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 8px 16px;
		margin: 16px 0 0;
		font-size: 14px;
	}
	dt {
		font: 11px var(--font-mono);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-subtle);
		padding-top: 3px;
	}
	dd {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
		overflow-wrap: anywhere;
	}
	.flow {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: 12px;
		padding: 0;
		list-style: none;
		counter-reset: step;
	}
	.flow li {
		counter-increment: step;
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--surface);
		padding: 14px 16px;
		font-size: 14px;
		color: var(--text-muted);
	}
	.flow li::before {
		content: counter(step, decimal-leading-zero);
		display: block;
		font: 600 12px var(--font-mono);
		color: var(--accent);
		margin-bottom: 6px;
	}
	.flow b {
		color: var(--text);
	}
</style>
