<script lang="ts">
	import { page } from '$app/state';
	import { getWinningOutcome } from '#lib/pool.ts';
	import { recordHref } from '#lib/record.ts';
	import type { Bet, Pick } from '#lib/types.ts';
	import FormerMemberTag from './FormerMemberTag.svelte';

	let { bet }: { bet: Bet } = $props();
	const winner = $derived(getWinningOutcome(bet));
	const pickers = $derived(
		(page.data.picks ?? []).filter(
			(pick: Pick) => winner !== undefined && pick.bet_id === bet.id && pick.outcome_id === winner.id
		)
	);
</script>

{#if winner && page.data.pool && (page.data.pool.status === 'CLOSED' || page.data.pool.status === 'RESOLVED') && page.data.user && !page.data.pickLoadError}
	<section class="mt-5 border-t border-[var(--border)] pt-4" aria-labelledby={`correct-pickers-${bet.id}`}>
		<h4 id={`correct-pickers-${bet.id}`} class="text-sm font-semibold text-[var(--text)]">
			Correct pickers — {winner.label}
		</h4>
		{#if pickers.length === 0}
			<p class="mt-2 text-sm text-[var(--text-muted)]">Nobody picked the winner.</p>
		{:else}
			<ul class="mt-3 space-y-2">
				{#each pickers as pick (pick.id)}
					<li class="text-sm font-semibold text-[var(--text)]">
						<a href={recordHref(pick.user.id)} class="hover:underline">{pick.user.name}</a>{#if pick.former_member}<FormerMemberTag />{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}
