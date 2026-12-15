<script lang="ts">
	import { choiceInputClass } from '#lib/form.ts';
	import type { RecordFilter } from '#lib/record.ts';
	import type { PlayedPool } from '#lib/types.ts';
	import { submitClass } from '#lib/form.ts';

	// Narrows a Record to some of the Pools on offer, folded away until wanted (US34). It never asks
	// for a Record of no Pools (34.12).
	let { pools, selected, filter }: { pools: PlayedPool[]; selected: string[]; filter: RecordFilter } = $props();

	// Seed from the URL, then let the effect below resync after each navigation.
	// svelte-ignore state_referenced_locally
	let chosen = $state([...selected]);
	$effect(() => {
		chosen = [...selected];
	});
</script>

<details class="group mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
	<summary
		class="cursor-pointer rounded-2xl px-4 py-3 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] transition group-open:text-[var(--text)] hover:text-[var(--text)]"
	>
		Choose Pools
	</summary>
	<form method="GET" class="border-t border-[var(--border)] p-4">
		{#if filter !== 'all'}
			<input type="hidden" name="show" value={filter} />
		{/if}
		<fieldset class="max-h-80 space-y-3 overflow-y-auto">
			<legend class="sr-only">Pools</legend>
			{#each pools as pool (pool.id)}
				<label class="flex items-center gap-3 text-sm">
					<input type="checkbox" name="pool" value={pool.id} bind:group={chosen} class="rounded {choiceInputClass}" />
					<span>{pool.name}</span>
				</label>
			{/each}
		</fieldset>
		<div class="mt-4 flex flex-wrap items-center gap-3">
			<button type="submit" disabled={chosen.length === 0} class={submitClass}>Show record</button>
			{#if chosen.length === 0}
				<p class="text-sm text-[var(--text-muted)]">Choose at least one Pool.</p>
			{/if}
		</div>
	</form>
</details>
