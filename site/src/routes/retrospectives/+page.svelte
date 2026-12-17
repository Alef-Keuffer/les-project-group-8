<script lang="ts">
	let { data } = $props();
	const anchor = (id: string) => id.toLowerCase();
</script>

<svelte:head>
	<title>PoolWithFriends: retrospective chain</title>
</svelte:head>

<main>
	<h1>Retrospective chain</h1>
	<p>
		Each <code>I&lt;N&gt;-DD&lt;k&gt;</code> action from a retrospective, and its outcome in iteration
		N+1's "What went well". An action not yet rated shows no outcome.
	</p>

	{#if data.actions.length}
		<table>
			<thead>
				<tr>
					<th>Id</th><th>Problem</th><th>Action</th><th>Owner</th><th>Outcome</th><th>Evidence</th>
				</tr>
			</thead>
			<tbody>
				{#each data.actions as action (action.id)}
					<tr id={anchor(action.id)}>
						<td><a href={action.source}><code>{action.id}</code></a></td>
						<td>{@html action.problem ?? ''}</td>
						<td>
							{@html action.action}
							{#each action.carriedFrom as old (old)}
								<br />Carried forward from <a href="#{anchor(old)}"><code>{old}</code></a>.
							{/each}
						</td>
						<td>{@html action.owner ?? ''}</td>
						{#if action.outcome}
							<td><a href={action.outcome.href}>{action.outcome.status}</a></td>
							<td>{@html action.outcome.evidence}</td>
						{:else}
							<td>Not rated yet</td>
							<td></td>
						{/if}
					</tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<p>No retrospective on this version names an action yet.</p>
	{/if}
</main>
