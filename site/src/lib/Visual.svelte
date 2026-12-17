<script lang="ts">
	import type { Visual } from './glance.ts';

	// A row's small visual (glance.ts): a meter, a sparkline, a few chips, or the gap mark.
	let { visual }: { visual: Visual } = $props();
	const max = $derived(visual.kind === 'bars' ? Math.max(1, ...visual.values) : 1);
</script>

{#if visual.kind === 'meter'}
	<span class="meter" aria-hidden="true"><i style:width="{visual.ratio * 100}%"></i></span>
{:else if visual.kind === 'bars'}
	<span class="bars" aria-hidden="true">
		{#each visual.values as value, i (i)}
			<i class:zero={!value} style:height="{value ? Math.max(15, (value / max) * 100) : 6}%"></i>
		{/each}
	</span>
{:else if visual.kind === 'chips'}
	<span class="chips">
		{#each visual.items as item (item)}<span class="chip">{item}</span>{/each}
	</span>
{:else}
	<span class="gap">gap</span>
{/if}

<style>
	.meter {
		display: block;
		height: 6px;
		border-radius: 99px;
		background: var(--surface-2);
		overflow: hidden;
	}
	.meter i {
		display: block;
		height: 100%;
		background: var(--accent);
		border-radius: 99px;
	}
	.bars {
		display: flex;
		align-items: flex-end;
		gap: 2px;
		height: 22px;
	}
	.bars i {
		flex: 1;
		background: var(--accent);
		border-radius: 2px 2px 0 0;
	}
	.bars i.zero {
		background: var(--border-strong);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		overflow: hidden;
		max-height: 22px;
	}
	.chip,
	.gap {
		font: 500 11px/1 var(--font-mono);
		padding: 4px 6px;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 100%;
	}
	.gap {
		display: inline-block;
		border-color: var(--warn);
		color: var(--warn);
		background: transparent;
	}
</style>
