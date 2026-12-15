<script lang="ts">
	import type { UserRecord } from '#lib/types.ts';

	// A Record's figures (US34): Pool wins first, then Accuracy, wins and losses.
	let { record }: { record: UserRecord } = $props();

	// Wins as a whole percentage of wins plus losses; a Record with neither has no Accuracy, not 0%.
	const resolved = $derived(record.wins + record.losses);
	const figures = $derived([
		['Pool wins', `${record.pools_won} of ${record.pools_resolved}`],
		['Accuracy', resolved === 0 ? '—' : `${Math.round((record.wins / resolved) * 100)}%`],
		['Wins', String(record.wins)],
		['Losses', String(record.losses)]
	]);
</script>

<dl class="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
	{#each figures as [label, value] (label)}
		<div class="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
			<dt class="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">{label}</dt>
			<dd class="mt-1 text-3xl font-bold tracking-tight text-[var(--text)]">{value}</dd>
		</div>
	{/each}
</dl>
