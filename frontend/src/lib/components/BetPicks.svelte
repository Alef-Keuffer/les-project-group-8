<script lang="ts">
	import { page } from '$app/state';
	import { getWinningOutcomeId } from '#lib/pool.ts';
	import { recordHref } from '#lib/record.ts';
	import type { Bet, Pick } from '#lib/types.ts';
	import FormerMemberTag from './FormerMemberTag.svelte';

	let { bet }: { bet: Bet } = $props();
	const isText = $derived(bet.answer_type === 'text');
	const winningOutcomeId = $derived(getWinningOutcomeId(bet));
	const picks = $derived((page.data.picks ?? []).filter((pick: Pick) => pick.bet_id === bet.id));
	const isPrivileged = $derived(
		Boolean(
			page.data.pool &&
				page.data.user &&
				(page.data.pool.creator?.id === page.data.user.id ||
					page.data.pool.decider?.id === page.data.user.id)
		)
	);
	const closed = $derived(Boolean(page.data.pool && page.data.pool.status !== 'OPEN'));
	// US48: everyone's Picks show once the Bet is revealed, or to the Creator/Decider once it is closed.
	const showPicks = $derived(
		Boolean(
			page.data.pool &&
				page.data.user &&
				!page.data.pickLoadError &&
				(bet.revealed || (isPrivileged && closed))
		)
	);
</script>

{#if showPicks}
	<section class="mt-5 border-t border-[var(--border)] pt-4" aria-labelledby={`picks-${bet.id}`}>
		<h4 id={`picks-${bet.id}`} class="text-sm font-semibold text-[var(--text)]">
			{isText ? "Everyone's answers" : "Everyone's picks"}
		</h4>
		{#if picks.length === 0}
			<p class="mt-2 text-sm text-[var(--text-muted)]">
				{isText ? 'No answers for this bet.' : 'No picks for this bet.'}
			</p>
		{:else}
			<ul class="mt-3 space-y-2">
				{#each picks as pick (pick.id)}
					<li class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-[var(--text)]">
						<span class="font-semibold"><a href={recordHref(pick.user.id)} class="hover:underline">{pick.user.name}</a>{#if pick.former_member}<FormerMemberTag />{/if}</span>
						{#if isText}
							<span class="min-w-0 text-[var(--text-muted)] wrap-anywhere">{pick.answer_text}</span>
							{#if bet.resolution?.type === 'text' && pick.is_correct !== undefined}
								<strong
									class={[
										'font-mono text-[11px] uppercase tracking-wider',
										pick.is_correct ? 'text-[var(--accent)]' : 'text-[var(--danger)]'
									]}
								>
									{pick.is_correct ? 'Correct' : 'Incorrect'}
								</strong>
							{/if}
						{:else}
							<span class="text-[var(--text-muted)]">
								{bet.options.find((option) => option.id === pick.outcome_id)?.label}
							</span>
						{/if}
						{#if winningOutcomeId !== null && pick.outcome_id === winningOutcomeId}
							<strong class="font-mono text-[11px] uppercase tracking-wider text-[var(--accent)]">Winner</strong>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}
