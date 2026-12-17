<script lang="ts">
	import type { Schema } from './openapi.ts';
	import ApiSchema from './ApiSchema.svelte';

	/** One schema of the API reference: its type, then its fields, array items or variants, nested. */
	let { schema, head = true }: { schema: Schema; head?: boolean } = $props();
</script>

{#if head}<span class="type">
		{#if schema.name}<code class="name">{schema.name}</code>{/if}
		<code>{schema.type}{schema.items ? ` of ${schema.items.name ?? schema.items.type}` : ''}</code>
		{#if schema.nullable}<span class="note">nullable</span>{/if}
		{#if schema.values}
			<span class="note">
				one of {#each schema.values as value, i (i)}{i ? ', ' : ''}<code>
						{JSON.stringify(value)}
					</code>{/each}
			</span>
		{/if}
		{#if schema.recursive}<span class="note">(itself)</span>{/if}
	</span>{/if}
{#if schema.description}<p class="description">{schema.description}</p>{/if}

{#if schema.fields}
	<ul class="fields">
		{#each schema.fields as field (field.name)}
			<li>
				<code class="field">{field.name}</code>
				{#if field.required}<span class="required">required</span>{/if}
				<ApiSchema schema={field.schema} />
			</li>
		{/each}
	</ul>
{/if}
{#if schema.items?.fields || schema.items?.variants}
	<!-- The array's line already names the item type. -->
	<ApiSchema schema={schema.items} head={false} />
{/if}
{#if schema.variants}
	<ol class="fields variants">
		{#each schema.variants as variant, i (i)}
			<li><ApiSchema schema={variant} /></li>
		{/each}
	</ol>
{/if}

<style>
	.type {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: baseline;
	}
	.type code {
		color: var(--text-muted);
	}
	.type .name {
		color: var(--text);
		background: var(--accent-soft);
		border-radius: 4px;
		padding: 0 4px;
	}
	.note {
		font-size: 13px;
		color: var(--text-subtle);
	}
	.description {
		margin: 2px 0 0;
		font-size: 14px;
		color: var(--text-muted);
	}
	.fields {
		margin: 6px 0 0;
		padding-left: 16px;
		border-left: 1px solid var(--border);
		list-style: none;
	}
	.fields li {
		margin: 8px 0;
		overflow-wrap: anywhere;
	}
	.variants {
		list-style: decimal inside;
	}
	.field {
		font-weight: 600;
		margin-right: 6px;
	}
	.required {
		margin-right: 6px;
		font: 500 10px/1 var(--font-mono);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--danger);
	}
</style>
