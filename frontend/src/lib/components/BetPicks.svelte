<script lang="ts">
	import { page } from '$app/state';
	import { getWinningOutcome } from '#lib/pool.ts';
	import { recordHref } from '#lib/record.ts';
	import type { Bet, Pick } from '#lib/types.ts';
	import FormerMemberTag from './FormerMemberTag.svelte';

	let { bet }: { bet: Bet } = $props();
	const isText = $derived(bet.answer_type === 'text');
	const winner = $derived(getWinningOutcome(bet));
	const picks = $derived<Pick[]>((page.data.picks ?? []).filter((pick: Pick) => pick.bet_id === bet.id));
	const correctPicks = $derived(winner ? picks.filter((pick) => pick.outcome_id === winner.id) : []);
	const otherOutcomes = $derived(bet.options.filter((option) => option.id !== winner?.id));
	const privileged = $derived(
		Boolean(
			page.data.pool &&
				page.data.user &&
				(page.data.pool.creator?.id === page.data.user.id ||
					page.data.pool.decider?.id === page.data.user.id)
		)
	);
	const closed = $derived(
		page.data.pool?.status === 'CLOSED' || page.data.pool?.status === 'RESOLVED'
	);
	// US48: everyone's Picks show once the Bet is revealed, or to the Creator/Decider once it is closed.
	const showPicks = $derived(
		Boolean(
			page.data.pool &&
				page.data.user &&
				!page.data.pickLoadError &&
				(bet.revealed || (privileged && closed))
		)
	);
</script>

{#snippet pickList(rows: Pick[], showOutcome: boolean)}
	<ul class="mt-2 space-y-2">
		{#each rows as pick (pick.id)}
			<li class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-[var(--text)]">
				<span class="font-semibold">
					<a href={recordHref(pick.user.id)} class="hover:underline">{pick.user.name}</a>
					{#if pick.former_member}<FormerMemberTag />{/if}
				</span>
				{#if isText}
					<span class="min-w-0 text-[var(--text-muted)] wrap-anywhere">{pick.answer_text}</span>
					{#if bet.resolution?.type === 'text' && pick.is_correct !== undefined}
						<strong class={['text-xs', pick.is_correct ? 'text-[var(--accent)]' : 'text-[var(--danger)]']}>
							{pick.is_correct ? 'Correct' : 'Incorrect'}
						</strong>
					{/if}
				{:else if showOutcome}
					<span class="text-[var(--text-muted)]">
						{bet.options.find((option) => option.id === pick.outcome_id)?.label}
					</span>
				{/if}
				{#if bet.resolution && pick.user_id === page.data.user?.id}
					<span class="text-xs text-[var(--text-muted)]">{isText ? 'Your answer' : 'Your pick'}</span>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet otherOutcomeList(includePicks: boolean)}
	<details class="mt-3">
		<summary class="cursor-pointer text-xs font-semibold text-[var(--text-muted)]">Other outcomes</summary>
		<ul class="mt-2 space-y-3">
			{#each otherOutcomes as outcome (outcome.id)}
				{@const rows = picks.filter((pick) => pick.outcome_id === outcome.id)}
				<li class="text-sm text-[var(--text)]">
					<span>{outcome.label}</span>
					{#if includePicks && rows.length}
						{@render pickList(rows, false)}
					{/if}
				</li>
			{/each}
		</ul>
	</details>
{/snippet}

{#if winner || bet.resolution?.type === 'text' || showPicks}
	<div class="mt-5 space-y-3 border-t border-[var(--border)] pt-4">
		{#if winner}
			<p role="status" class="text-sm text-[var(--text-muted)]">
				Resolved — winning outcome: <strong class="text-[var(--accent)]">{winner.label}</strong>
			</p>
		{:else if bet.resolution?.type === 'text'}
			<p role="status" class="text-sm font-semibold text-[var(--accent)]">Resolved</p>
		{/if}

		{#if showPicks}
			<section aria-labelledby={`picks-${bet.id}`}>
				<h4 id={`picks-${bet.id}`} class="text-sm font-semibold text-[var(--text)]">
					{isText ? "Everyone's answers" : "Everyone's picks"}
				</h4>
				{#if picks.length === 0}
					<p class="mt-2 text-sm text-[var(--text-muted)]">
						{isText ? 'No answers for this bet.' : 'No picks for this bet.'}
					</p>
				{:else if winner}
					<section class="mt-3" aria-labelledby={`correct-picks-${bet.id}`}>
						<h5 id={`correct-picks-${bet.id}`} class="text-xs font-semibold text-[var(--accent)]">Correct picks</h5>
						{#if correctPicks.length > 0}
							{@render pickList(correctPicks, false)}
						{:else}
							<p class="mt-1 text-sm text-[var(--text-muted)]">Nobody picked the winner.</p>
						{/if}
					</section>
				{:else}
					{@render pickList(picks, true)}
				{/if}
				{#if winner}{@render otherOutcomeList(true)}{/if}
			</section>
		{:else if winner}
			{@render otherOutcomeList(false)}
		{/if}
	</div>
{/if}
