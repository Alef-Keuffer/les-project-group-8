<script lang="ts">
	import { resolve } from '$app/paths';
	import LinePage, { type Figure, type Gap } from '#lib/LinePage.svelte';
	import { testLinks } from '#lib/traceability.ts';

	let { data } = $props();
	const cov = $derived(data.coverage);
	const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
	const SUITE: Record<string, string> = { backend: 'pytest', e2e: 'Playwright' };
	const at = $derived({ repo: data.repo, target: data.target, junit: data.junit });

	const figures: Figure[] = $derived(
		cov
			? [
					{
						label: 'Automated',
						figure: `${pct(cov.done.tested, cov.done.total)}%`,
						visual: {
							kind: 'meter',
							ratio: cov.done.total ? cov.done.tested / cov.done.total : 0
						},
						note: `${cov.done.tested} of ${cov.done.total} criteria of Done stories`
					},
					{
						label: 'Tests passed',
						figure: `${cov.tests.passed}/${cov.tests.total}`,
						note: Object.entries(data.junit)
							.map(([suite, o]) => `${SUITE[suite] ?? suite} run ${o.run_id ?? 'none'}`)
							.join(' · ')
					},
					{
						label: 'Gaps',
						figure: String(cov.gaps.length),
						note: 'criteria of Done stories with no test'
					}
				]
			: []
	);
	const gaps: Gap[] = $derived(
		cov
			? cov.gaps.map(({ story, ac }) => ({
					label: `${story.id} · AC ${ac.id}`,
					text: ac.manual ? `Checked by hand: ${ac.manual}` : 'No automated test.',
					href: `#${story.id}`
				}))
			: [{ label: 'traceability.json', text: 'Not generated for this build, so no AC is shown.' }]
	);
	/** A cell's colour by the share of its ACs with a test: full, most, some, none. */
	const tone = (tested: number, total: number) =>
		tested === total ? 'full' : tested / total >= 0.5 ? 'most' : tested ? 'some' : 'none';
</script>

<svelte:head>
	<title>Acceptance Tests: {data.ref}</title>
</svelte:head>

<LinePage
	line={data.line}
	section={data.section}
	lede="From each story's acceptance criteria to the tests that name them, and their result in the CI run this build read."
	{figures}
	{gaps}
	source={{
		text: `Generated from traceability.json at ${data.target}; every AC is in docs/stories/.`,
		href: `https://github.com/${data.repo}/tree/${data.target}/docs/stories`,
		label: 'Stories on GitHub'
	}}
>
	{#snippet summary()}
		{#if cov}
			<ul>
				<li>
					<b>{cov.done.tested} of {cov.done.total}</b> acceptance criteria of Done stories have an automated
					test.
				</li>
				<li>
					<b>{cov.tests.passed} of {cov.tests.total}</b> distinct tests passed in the runs this build
					read.
				</li>
				<li>
					<b>{cov.gaps.length} {cov.gaps.length === 1 ? 'gap' : 'gaps'}</b> in Done stories, listed below,
					not hidden.
				</li>
			</ul>
		{:else}
			<p class="warn">
				No <code>traceability.json</code> in this build, so there is nothing to count.
			</p>
		{/if}
	{/snippet}

	{#if cov}
		<section aria-labelledby="stories">
			<div class="section-h">
				<h2 id="stories">Stories</h2>
				<span class="muted">Colour is the share of a story's criteria with a test. Pick one.</span>
			</div>
			<div class="heat">
				{#each cov.stories as story (story.id)}
					<a
						class="cell {tone(story.tested, story.total)}"
						href="#{story.id}"
						title="{story.title} ({story.status})"
					>
						{story.id}<small>{story.tested}/{story.total}</small>
					</a>
				{/each}
			</div>

			<div class="stories">
				{#each cov.stories as story (story.id)}
					<details id={story.id}>
						<summary>
							<span class="id">{story.id}</span>
							<span class="t">{story.title}</span>
							<span class="muted">{story.status}</span>
							<span class="pill" class:ok={story.tested === story.total}>
								{story.tested}/{story.total}
							</span>
						</summary>
						{#each story.acs as ac (ac.id)}
							<div class="ac">
								<code>{ac.id}</code>
								{#if ac.tests.length}
									<details>
										<summary>
											{Object.entries(ac.counts)
												.map(([suite, n]) => `${n} ${SUITE[suite] ?? suite}`)
												.join(' · ')}
											{ac.tests.length === 1 ? 'test' : 'tests'}
										</summary>
										<ul class="tests">
											{#each ac.tests as test (test.suite + test.name)}
												{@const links = testLinks(test, at)}
												<li>
													<a href={links.source}><code>{test.name}</code></a>
													{test.result}{#if links.run}, <a href={links.run}>run</a>{/if}
												</li>
											{/each}
										</ul>
									</details>
									<span class="pill ok" class:gap={ac.result === 'failing'}>{ac.result}</span>
								{:else}
									<span class="muted">
										{ac.manual ? `Checked by hand: ${ac.manual}` : 'No automated test yet.'}
									</span>
									<span class="pill gap">gap</span>
								{/if}
							</div>
						{/each}
					</details>
				{/each}
			</div>
		</section>
	{/if}
	<p class="muted files">
		The data: <a href="{resolve('/')}traceability.json"><code>traceability.json</code></a>.
	</p>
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
	.heat {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
		gap: 6px;
	}
	.cell {
		border-radius: 8px;
		padding: 8px 6px;
		font: 600 12px var(--font-mono);
		text-align: center;
		text-decoration: none;
		color: var(--accent-fg);
	}
	.cell small {
		display: block;
		font-weight: 400;
		opacity: 0.8;
		font-size: 10px;
	}
	.cell:hover,
	.cell:focus-visible {
		outline: 2px solid var(--text);
		outline-offset: 1px;
	}
	.full {
		background: var(--accent);
	}
	.most {
		background: color-mix(in srgb, var(--accent) 55%, var(--surface-2));
	}
	.some {
		background: color-mix(in srgb, var(--warn) 60%, var(--surface-2));
	}
	.none {
		background: var(--warn);
	}
	.stories {
		margin-top: 20px;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		overflow: hidden;
	}
	.stories > details + details {
		border-top: 1px solid var(--border);
	}
	.stories > details > summary {
		display: grid;
		grid-template-columns: 52px 1fr auto auto;
		gap: 12px;
		align-items: center;
		padding: 10px 16px;
	}
	.stories > details > summary:hover {
		background: var(--surface-hover);
	}
	.id {
		font: 600 12px var(--font-mono);
	}
	.t {
		font-weight: 600;
	}
	.ac {
		display: grid;
		grid-template-columns: 52px 1fr auto;
		gap: 12px;
		align-items: start;
		padding: 8px 16px;
		border-top: 1px solid var(--border);
		font-size: 13px;
	}
	.ac summary {
		color: var(--text-muted);
	}
	.tests {
		margin: 6px 0 0;
		padding-left: 16px;
		overflow-wrap: anywhere;
	}
	.files {
		margin-top: 24px;
		font-size: 13px;
	}
	@media (max-width: 640px) {
		.stories > details > summary {
			grid-template-columns: 44px 1fr auto;
		}
		.stories > details > summary .muted {
			display: none;
		}
		.ac {
			grid-template-columns: 44px 1fr auto;
			padding: 8px 12px;
		}
	}
</style>
