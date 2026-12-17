<script lang="ts">
	import { resolve } from '$app/paths';
	import LinePage, { type Figure, type Gap } from '#lib/LinePage.svelte';

	let { data } = $props();
	const report = $derived(data.report);
	const doc = $derived(data.page && `${resolve('/')}${data.page}`);
	const issue = (n: number) => `https://github.com/${data.repo}/issues/${n}`;

	const figures: Figure[] = $derived(
		report
			? [
					...(report.services
						? [
								{
									label: 'Domain services, branches',
									figure: `${report.services.branch}%`,
									visual: { kind: 'meter' as const, ratio: report.services.branch / 100 },
									note: `${report.services.branches} branches in ${report.services.files} service files`
								}
							]
						: []),
					...report.suites.flatMap((suite) =>
						suite.total?.branch != null
							? [
									{
										label: `${suite.name}, branches`,
										figure: `${suite.total.branch}%`,
										visual: { kind: 'meter' as const, ratio: suite.total.branch / 100 },
										note: `${suite.total.branches != null ? `${suite.total.branches} branches · ` : ''}${suite.total.line}% of lines`
									}
								]
							: []
					),
					{
						label: 'Named gaps',
						figure: String(report.knownGaps.length + report.untested.length),
						note: 'untested, as the policy and report say'
					}
				]
			: []
	);

	const gaps: Gap[] = $derived([
		...(data.path
			? report
				? [
						...(report.policy
							? []
							: [{ label: 'Testing policy', text: `${data.path} has no "## Testing policy".` }]),
						...(report.coverage
							? []
							: [{ label: 'Metrics report', text: `${data.path} has no "### Coverage" report.` }]),
						...report.knownGaps.map((g) => ({
							label: `#${g.issue}`,
							text: `Untested: ${g.text}.`,
							href: issue(g.issue)
						})),
						...report.untested.map((u) => ({
							label: u.file,
							text: `${u.suite}: no line covered in the metrics report.`
						}))
					]
				: [{ label: data.path, text: 'The claim links it, but this checkout has no such file.' }]
			: [{ label: 'Testing document', text: "The claim's Unit Tests section links no document." }]),
		{
			label: 'Tests per pull request',
			text: 'Not listed in this build; the compare shows each change with its tests.',
			href: data.compare ?? undefined
		}
	]);
</script>

<svelte:head>
	<title>Unit Tests: {data.ref}</title>
</svelte:head>

<LinePage
	line={data.line}
	section={data.section}
	lede="What the testing policy says is tested and what is not, next to the coverage the CI runs measured."
	{figures}
	{gaps}
	source={{
		text: data.path
			? `Read from ${data.path} at ${data.target}.`
			: `No testing document in the claim at ${data.target}.`,
		href: `https://github.com/${data.repo}/blob/${data.target}/${data.path ?? data.claim ?? ''}`,
		label: 'Source on GitHub'
	}}
>
	{#snippet summary()}
		{#if report}
			<ul>
				{#if report.services}
					<li>
						<b>{report.services.branch}% of {report.services.branches} branches</b> in the domain services
						run under a test.
					</li>
				{/if}
				{#each report.suites as suite (suite.name)}
					{#if suite.total}
						<li>
							<b>{suite.name}</b>: {suite.total.line}% of lines, {suite.total.branch}% of branches.
						</li>
					{/if}
				{/each}
				<li>
					<b>{report.knownGaps.length + report.untested.length} named gaps</b>, listed below, not
					hidden.
				</li>
			</ul>
		{:else}
			<p class="warn">No testing document to read, so there is nothing to count.</p>
		{/if}
	{/snippet}

	{#if report}
		<div class="pair">
			<section class="panel" aria-labelledby="policy">
				<div class="panel-h">
					<h2 id="policy">Testing policy</h2>
					{#if doc}<a class="pill" href="{doc}#testing-policy">Open as a page</a>{/if}
				</div>
				{#if report.policy}
					<div class="doc">{@html report.policy}</div>
				{:else}
					<p><span class="pill gap">gap</span> The document has no testing policy.</p>
				{/if}
			</section>
			<section class="panel" aria-labelledby="metrics">
				<div class="panel-h">
					<h2 id="metrics">Metrics report</h2>
					{#if doc}<a class="pill" href="{doc}#coverage">In the document</a>{/if}
				</div>
				{#if report.coverage}
					<div class="doc">{@html report.coverage}</div>
				{:else}
					<p><span class="pill gap">gap</span> The document has no coverage report.</p>
				{/if}
			</section>
		</div>
	{/if}

	<section class="block" aria-labelledby="changes">
		<h2 id="changes">Tests with their changes</h2>
		{#if data.compare}
			<p class="muted">
				Every change since <code>{data.from}</code>, tests beside the code they cover:
				<a href={data.compare}>{data.from}...{data.target}</a>.
			</p>
		{:else}
			<p><span class="pill gap">gap</span> No earlier tag in this checkout to compare with.</p>
		{/if}
	</section>
</LinePage>

<style>
	.muted {
		color: var(--text-muted);
	}
	.warn {
		color: var(--warn);
	}
	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 16px;
		align-items: start;
	}
	.panel {
		min-width: 0;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		padding: 4px 20px 16px;
	}
	.panel-h {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.panel-h h2 {
		font-size: 20px;
	}
	.doc {
		font-size: 14px;
		overflow-wrap: anywhere;
	}
	.doc :global(h3) {
		font-size: 15px;
		margin: 20px 0 8px;
	}
	.doc :global(table) {
		margin: 8px 0;
		font-size: 13px;
	}
	.doc :global(td),
	.doc :global(th) {
		background: var(--bg);
	}
	.doc :global(:not(pre) > code) {
		background: var(--surface-2);
		border-radius: 4px;
		padding: 0.1em 0.35em;
	}
	.block {
		margin-top: 32px;
	}
	.block h2 {
		font-size: 20px;
	}
	@media (max-width: 900px) {
		.pair {
			grid-template-columns: 1fr;
		}
	}
</style>
