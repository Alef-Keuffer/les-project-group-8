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
				!page.data.pickLoadError &&
				(bet.revealed || (privileged && closed))
		)
	);
	// The winner leads; the other outcomes keep the order the Creator gave them.
	const outcomes = $derived(winner ? [winner, ...bet.options.filter((option) => option.id !== winner.id)] : bet.options);
	const myPick = $derived(showPicks ? picks.find((pick) => pick.user_id === page.data.user?.id) : undefined);
	const myOutcome = $derived(bet.options.find((option) => option.id === myPick?.outcome_id));
</script>

{#snippet picker(pick: Pick)}
	<span>
		<a href={recordHref(pick.user.id)} class="hover:underline">{pick.user.name}</a>
		{#if pick.user_id === page.data.user?.id}<span class="text-[var(--text-subtle)]">(you)</span>{/if}
		{#if pick.former_member}<FormerMemberTag />{/if}
	</span>
{/snippet}

<!-- One bar per outcome, filled by its share of the Picks. -->
{#snippet outcomeBars()}
	<ul class="mt-2 space-y-2">
		{#each outcomes as outcome (outcome.id)}
			{@const rows = picks.filter((pick) => pick.outcome_id === outcome.id)}
			{@const isWinner = outcome.id === winner?.id}
			<li
				class={[
					'relative overflow-hidden rounded-md border text-sm text-[var(--text)]',
					outcome.id === myOutcome?.id ? 'border-[var(--border-strong)]' : 'border-[var(--border)]'
				]}
			>
				<div
					aria-hidden="true"
					class={['absolute inset-y-0 left-0', isWinner ? 'bg-[var(--accent-soft)]' : 'bg-[var(--surface-2)]']}
					style:width={`${(rows.length / picks.length) * 100}%`}
				></div>
				<div class="relative flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2">
					<span class="font-semibold">{outcome.label}</span>
					{#if isWinner}
						<span class="rounded border border-[var(--accent-border)] px-1.5 text-xs font-semibold">Winner</span>
					{/if}
					<span class="flex min-w-0 flex-wrap gap-x-2 text-[var(--text-muted)]">
						{#each rows as pick (pick.id)}{@render picker(pick)}{/each}
					</span>
					<span class="ml-auto text-xs text-[var(--text-muted)]">
						{rows.length}
						{rows.length === 1 ? 'pick' : 'picks'}
					</span>
				</div>
			</li>
		{/each}
	</ul>
{/snippet}

{#if winner || bet.resolution?.type === 'text' || showPicks}
	<div class="mt-5 space-y-3 border-t border-[var(--border)] pt-4">
		{#if winner}
			<p role="status" class="text-sm text-[var(--text-muted)]">
				Resolved — winning outcome: <strong class="text-[var(--text)]">{winner.label}</strong>
			</p>
			{#if myOutcome}
				<p
					class={[
						'rounded-md border px-3 py-2 text-sm font-semibold',
						myOutcome.id === winner.id
							? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text)]'
							: 'border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)]'
					]}
				>
					You picked {myOutcome.label} — {myOutcome.id === winner.id ? 'correct' : `${winner.label} won`}
				</p>
			{/if}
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
				{:else if isText}
					<ul class="mt-2 space-y-2">
						{#each picks as pick (pick.id)}
							<li class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-[var(--text)]">
								<span class="font-semibold">{@render picker(pick)}</span>
								<span class="min-w-0 text-[var(--text-muted)] wrap-anywhere">{pick.answer_text}</span>
								{#if bet.resolution?.type === 'text' && pick.is_correct !== undefined}
									<strong class={['text-xs', pick.is_correct ? 'text-[var(--accent)]' : 'text-[var(--danger)]']}>
										{pick.is_correct ? 'Correct' : 'Incorrect'}
									</strong>
								{/if}
							</li>
						{/each}
					</ul>
				{:else}
					{@render outcomeBars()}
				{/if}
			</section>
		{/if}
	</div>
{/if}
