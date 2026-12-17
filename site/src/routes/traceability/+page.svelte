<script lang="ts">
	import { filterStories, testLinks } from '#lib/traceability.ts';

	let { data } = $props();
	const stories = $derived(data.report?.stories ?? []);
	const choices = (field: 'outcome' | 'epic') =>
		[...new Set(stories.map((s) => s.frontmatter[field]).filter(Boolean))].sort();
	let outcome = $state('');
	let epic = $state('');
	let gapsOnly = $state(false);
	const shown = $derived(filterStories(stories, { outcome, epic, gapsOnly }));
	const at = $derived({ repo: data.repo, target: data.target, junit: data.report?.junit ?? {} });
</script>

<svelte:head>
	<title>Traceability: {data.ref}</title>
</svelte:head>

<main>
	<h1>Traceability</h1>
	{#if !data.report}
		<p>No <code>traceability.json</code> in this build.</p>
	{:else}
		<p>
			Each story, its acceptance criteria, the tests that name them and their results, from
			<a href="../traceability.json">the generated data</a>. Each test links its source at
			<code>{data.target}</code> and the CI run its result came from.
		</p>
		<form>
			<label>
				Outcome
				<select bind:value={outcome}>
					<option value="">All</option>
					{#each choices('outcome') as o (o)}<option>{o}</option>{/each}
				</select>
			</label>
			<label>
				Epic
				<select bind:value={epic}>
					<option value="">All</option>
					{#each choices('epic') as e (e)}<option>{e}</option>{/each}
				</select>
			</label>
			<label><input type="checkbox" bind:checked={gapsOnly} /> Gaps only</label>
		</form>
		<p>{shown.length} of {stories.length} stories.</p>

		{#each shown as story (story.id)}
			<section>
				<h2 id={story.id}>
					{story.id}: {story.title}
					<small>
						{story.status} · {story.frontmatter.outcome ?? '-'} · {story.frontmatter.epic ?? '-'}
					</small>
				</h2>
				<table>
					<thead><tr><th>AC</th><th>Test</th><th>Result</th><th>Run</th></tr></thead>
					<tbody>
						{#each story.acs as ac (ac.id)}
							{#each ac.tests.length ? ac.tests : [null] as test, i (i)}
								<tr class:retired={!ac.live}>
									{#if i === 0}
										<td rowspan={ac.tests.length || 1}>
											{ac.id}
											{#if ac.superseded}<em>superseded</em>{:else if !ac.live}<em>
													obsolete
												</em>{/if}
										</td>
									{/if}
									{#if test}
										{@const links = testLinks(test, at)}
										<td><a href={links.source}><code>{test.name}</code></a></td>
										<td class={test.result.replaceAll(' ', '-')}>{test.result}</td>
										<td>
											{#if links.run}<a href={links.run}>run</a>{/if}
										</td>
									{:else}
										<td colspan="3">
											{#if !ac.live}-{:else if ac.manual}Manual: {ac.manual}{:else}<strong>
													No test
												</strong>{/if}
										</td>
									{/if}
								</tr>
							{/each}
						{/each}
					</tbody>
				</table>
			</section>
		{/each}
	{/if}
</main>

<style>
	form {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
	}
	small {
		font-weight: normal;
		color: var(--text-muted);
	}
	.retired {
		color: var(--text-subtle);
	}
	.passed {
		background: var(--accent-soft);
	}
	.failed {
		color: var(--danger);
	}
</style>
