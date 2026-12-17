<script lang="ts">
	import ApiSchema from '#lib/ApiSchema.svelte';

	let { data } = $props();
	const api = $derived(data.api);
</script>

<svelte:head>
	<title>{api.title}: {data.ref}</title>
</svelte:head>

<header class="head">
	<p class="crumbs label"><code>{data.path}</code></p>
	<h1>{api.title} <span class="version">v{api.version}</span></h1>
</header>

<div class="layout">
	<nav class="toc" aria-label="Endpoints">
		<p class="label">Endpoints</p>
		<ol>
			{#each api.operations as op (op.id)}
				<li>
					<a href={`#${op.id}`}><span class="method">{op.method}</span> {op.path}</a>
				</li>
			{/each}
		</ol>
	</nav>

	<article class="api">
		{#if api.description}<p class="intro">{api.description}</p>{/if}
		{#if api.servers.length}
			<ul class="servers">
				{#each api.servers as server (server.url)}
					<li><code>{server.url}</code> {server.description ?? ''}</li>
				{/each}
			</ul>
		{/if}

		{#each api.operations as op (op.id)}
			<section class="op" id={op.id}>
				<h2>
					<span class="method">{op.method}</span>
					<code class="path">{op.path}</code>
				</h2>
				{#if op.summary}<p class="summary">
						{op.summary}{#if op.auth}<span class="auth">logged in</span>{/if}
					</p>{/if}
				{#if op.description}<p class="description">{op.description}</p>{/if}

				{#if op.parameters.length}
					<h3 class="label">Parameters</h3>
					<ul class="list">
						{#each op.parameters as p (p.in + p.name)}
							<li>
								<code class="name">{p.name}</code>
								<span class="in">{p.in}</span>
								{#if p.required}<span class="required">required</span>{/if}
								<ApiSchema schema={p.schema} />
								{#if p.description}<p class="description">{p.description}</p>{/if}
							</li>
						{/each}
					</ul>
				{/if}

				{#if op.request}
					<h3 class="label">
						Request body <span class="in">{op.request.contentType}</span>
						{#if op.request.required}<span class="required">required</span>{/if}
					</h3>
					<div class="list"><ApiSchema schema={op.request.schema} /></div>
				{/if}

				<h3 class="label">Responses</h3>
				<ul class="list">
					{#each op.responses as r (r.status)}
						<li>
							<code class="status" class:error={/^[45]/.test(r.status)}>{r.status}</code>
							{r.description}
							{#if r.schema}
								<div class="body">
									<span class="in">{r.contentType}</span>
									<ApiSchema schema={r.schema} />
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/each}

		<p class="source">
			<a href={data.source}>source on <code>{data.ref}</code></a>
		</p>
	</article>
</div>

<style>
	.head {
		margin-left: 260px;
		max-width: 820px;
	}
	.head h1 {
		margin: 8px 0 0;
	}
	.crumbs {
		margin: 16px 0 0;
	}
	.version {
		font: 500 14px var(--font-mono);
		color: var(--text-muted);
	}
	.layout {
		display: grid;
		grid-template-columns: 220px minmax(0, 1fr);
		gap: 40px;
		align-items: start;
	}
	.toc {
		position: sticky;
		top: 80px;
		max-height: calc(100vh - 100px);
		padding-top: 16px;
		overflow-y: auto;
		font-size: 13px;
	}
	.toc ol {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
	}
	.toc li {
		margin: 6px 0;
		overflow-wrap: anywhere;
	}
	.toc a {
		color: var(--text-muted);
		text-decoration: none;
		font-family: var(--font-mono);
		font-size: 12px;
	}
	.toc a:hover {
		color: var(--text);
	}
	.toc .method {
		display: inline-block;
		min-width: 52px;
	}
	/* On a phone the endpoint list sits above the reference, never over it. */
	@media (max-width: 900px) {
		.head {
			margin-left: 0;
		}
		.layout {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}
		.toc {
			position: static;
			max-height: none;
			border-bottom: 1px solid var(--border);
			padding-bottom: 8px;
		}
	}
	.api {
		max-width: 820px;
	}
	.intro {
		margin-top: 16px;
	}
	.servers {
		padding-left: 18px;
		font-size: 14px;
		color: var(--text-muted);
	}
	.servers li {
		overflow-wrap: anywhere;
	}
	.op {
		margin: 24px 0;
		padding: 4px 20px 12px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 8px;
		scroll-margin-top: 80px;
	}
	.op h2 {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
		font-size: 17px;
		margin: 14px 0 6px;
	}
	.method {
		font: 600 12px/1 var(--font-mono);
		letter-spacing: 0.04em;
	}
	.op h2 .method {
		padding: 5px 8px;
		border-radius: 4px;
		background: var(--accent-soft);
		border: 1px solid var(--accent-border);
	}
	.path {
		overflow-wrap: anywhere;
	}
	.summary {
		margin: 4px 0;
		font-weight: 600;
	}
	.auth {
		margin-left: 8px;
		font: 500 10px/1 var(--font-mono);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		padding: 3px 6px;
		border: 1px solid var(--border-strong);
		border-radius: 4px;
		color: var(--text-muted);
	}
	.description {
		margin: 4px 0;
		font-size: 14px;
		color: var(--text-muted);
	}
	h3.label {
		margin: 18px 0 6px;
		color: var(--text-subtle);
	}
	.list {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.list > li {
		padding: 8px 0;
		border-top: 1px solid var(--border);
		overflow-wrap: anywhere;
	}
	.name {
		font-weight: 600;
		margin-right: 6px;
	}
	.in {
		font: 500 11px var(--font-mono);
		color: var(--text-subtle);
		margin-right: 6px;
	}
	.required {
		margin-right: 6px;
		font: 500 10px/1 var(--font-mono);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--danger);
	}
	.status {
		font-weight: 600;
		margin-right: 6px;
	}
	.status.error {
		color: var(--warn);
	}
	.body {
		margin-top: 6px;
	}
	.source {
		margin-top: 32px;
		padding: 10px 14px;
		border: 1px dashed var(--border-strong);
		border-radius: 8px;
		font-size: 13px;
		color: var(--text-muted);
	}
</style>
