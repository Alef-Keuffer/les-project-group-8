<script lang="ts">
	import type { PoolStatus } from '#lib/types.ts';

	let {
		isCreator,
		status,
		betCount
	}: {
		isCreator: boolean;
		status: PoolStatus;
		betCount: number;
	} = $props();
</script>

{#if isCreator && status === 'OPEN' && betCount === 0}
	<p
		role="status"
		class="mt-6 rounded-xl border border-[var(--warn-border)] bg-[var(--warn-soft)] px-4 py-3 text-sm font-semibold text-[var(--warn)]"
	>
		This pool has no bets yet.
		<a href="#add-bet-heading" class="underline underline-offset-2">Add a bet</a> before sharing it.
	</p>
{/if}
