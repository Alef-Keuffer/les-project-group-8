<script lang="ts">
	import { page } from '$app/state';
	import BetCard from '#lib/components/BetCard.svelte';
	import BetForm from '#lib/components/BetForm.svelte';
	import EmptyPoolWarning from '#lib/components/EmptyPoolWarning.svelte';
	import MembersLink from '#lib/components/MembersLink.svelte';
	import MembershipPanel from '#lib/components/MembershipPanel.svelte';
	import Leaderboard from '#lib/components/Leaderboard.svelte';
	import LocalTime from '#lib/components/LocalTime.svelte';
	import PoolCreated from '#lib/components/PoolCreated.svelte';
	import { secondaryButtonClass } from '#lib/form.ts';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import { isClosingSoon } from '#lib/format.ts';
	import { pickVisibilitySummary } from '#lib/pool.ts';
	import { recordHref } from '#lib/record.ts';
	import { pageTitle } from '#lib/site.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let hydrated = $state(false);
	$effect(() => {
		hydrated = true;
	});
	const loginHref = $derived(`/login?redirectTo=${encodeURIComponent(`/pools/${data.pool?.id ?? ''}`)}`);
</script>

<svelte:head>
	<title>{pageTitle(data.pool?.name ?? 'Pool')}</title>
</svelte:head>

<div class="mx-auto max-w-3xl">
	<a
		href="/"
		class="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--text-muted)] transition hover:text-[var(--text)]"
	>
		← Back to pools
	</a>

	{#if data.loadError}
		<p
			role="alert"
			class="mt-6 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
		>
			Could not load the pool: {data.loadError}
		</p>
	{:else if data.pool}
		{@const pool = data.pool}
		<div class="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
			<div class="flex flex-wrap items-start justify-between gap-4">
				<h1 dir="auto" class="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
					{pool.name}
				</h1>
				<div class="flex flex-wrap items-center gap-2.5">
					{#if pool.view === 'full'}
						<MembersLink poolId={pool.id} pending={data.pendingRequests} />
						{#if data.user?.id === pool.creator.id}
							<a href={`/pools/${pool.id}/manage`} class={[secondaryButtonClass, 'inline-flex min-h-9 items-center']}>Manage pool</a>
						{/if}
					{/if}
					<StatusBadge
						status={pool.status}
						closingSoon={hydrated && pool.status === 'OPEN' && isClosingSoon(pool.deadline)}
					/>
				</div>
			</div>
			{#if pool.description}
				<p dir="auto" class="mt-2.5 text-sm leading-relaxed text-[var(--text-muted)]">{pool.description}</p>
			{/if}
			<div class="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-[var(--border)] pt-4">
				<p class="font-mono text-xs text-[var(--text-muted)]">Deadline <LocalTime iso={pool.deadline} /></p>
				{#if pool.view === 'full' && pool.lock_at}
					<p class="font-mono text-xs text-[var(--warn)]">Picks lock <LocalTime iso={pool.lock_at} /></p>
				{/if}
				{#if pool.view === 'full'}
					<p class="font-mono text-xs text-[var(--text-muted)]">
						Picks show {pickVisibilitySummary(pool.pick_visibility)}{#if pool.pick_visibility ===
							'at_reveal_time' && pool.reveal_at}
							· Reveal <LocalTime iso={pool.reveal_at} />{/if}
					</p>
				{/if}
				<p class="text-xs text-[var(--text-subtle)]">
					By <a href={recordHref(pool.creator.id)} class="hover:underline">{pool.creator.name}</a>
				</p>
			</div>
		</div>

		<MembershipPanel {pool} loggedIn={data.loggedIn} user={data.user} {loginHref} {form} />

		{#if pool.view === 'preview'}
			<!-- A non-Member of an unlisted Pool gets only enough to ask to join (US37). -->
			<p class="mt-6 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)]/50 p-6 text-sm text-[var(--text-muted)]">
				This pool is unlisted. Only its members can see its bets and leaderboard.
			</p>
		{:else}
			{#if data.created && data.user?.id === pool.creator.id && !pool.listed}
				<PoolCreated inviteUrl={new URL(`/pools/${pool.id}`, page.url.origin).href} />
			{:else if data.created && data.user?.id === pool.creator.id}
				<p
					role="status"
					class="mt-6 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 text-sm font-semibold text-[var(--accent)]"
				>
					Pool created. Add your first bet below.
				</p>
			{/if}
			<EmptyPoolWarning
				isCreator={data.user?.id === pool.creator.id}
				status={pool.status}
				betCount={pool.bets.length}
			/>
			{#if data.pickLoadError}
				<p
					role="alert"
					class="mt-6 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
				>
					Could not load picks: {data.pickLoadError}
				</p>
			{/if}
			{#if (form?.action === 'pick' || form?.action === 'withdrawPick' || form?.action === 'deleteBet') && form.error && !pool.bets.some((bet) => bet.id === form?.betId)}
				<p
					role="alert"
					class="mt-6 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
				>
					{form.error}
				</p>
			{/if}

			<!-- A Pool has no Leaderboard until its deadline has passed. -->
			{#if pool.status === 'CLOSED' || pool.status === 'RESOLVED'}
				{#if data.leaderboardLoadError}
					<p
						role="alert"
						class="mt-8 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
					>
						Could not load leaderboard: {data.leaderboardLoadError}
					</p>
				{:else}
					<Leaderboard entries={data.leaderboard} currentUserId={data.user?.id ?? null} {recordHref} />
				{/if}
			{/if}

			<section class="mt-8 space-y-4" aria-labelledby="bets-heading">
				<h2 id="bets-heading" class="text-xl font-bold tracking-tight text-[var(--text)]">Bets</h2>
				{#if form?.action === 'deleteBet' && form.deleted}
					<p role="status" class="text-sm font-semibold text-[var(--accent)]">Bet deleted.</p>
				{/if}
				{#if pool.bets.length === 0}
					<p class="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)]/50 p-6 text-sm text-[var(--text-muted)]">
						No bets yet.
					</p>
				{/if}
				{#each pool.bets as bet (bet.id)}
					<BetCard
						{bet}
						poolStatus={pool.status}
						pick={data.picks.find((pick) => pick.bet_id === bet.id && pick.user_id === data.user?.id)}
						loggedIn={data.loggedIn}
						user={data.user}
						member={pool.membership === 'member'}
						isCreator={data.user?.id === pool.creator.id}
						{loginHref}
						form={(form?.action === 'pick' || form?.action === 'withdrawPick') && form.betId === bet.id ? form : null}
					/>
				{/each}
			</section>

			{#if data.user?.id === pool.creator.id}
				<section
					class="mt-10 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6"
					aria-labelledby="add-bet-heading"
				>
					<h2 id="add-bet-heading" class="mb-5 text-xl font-bold tracking-tight text-[var(--text)]">
						Add a bet
					</h2>
					{#if pool.status === 'OPEN'}
						{#if form?.action === 'addBet' && form.added}
							<p role="status" class="mb-5 text-sm font-semibold text-[var(--accent)]">Bet added.</p>
						{/if}
						<BetForm form={form?.action === 'addBet' ? form : null} />
					{:else if pool.status === 'LOCKED'}
						<p class="text-sm text-[var(--text-muted)]">
							Picks are locked. Bets cannot be added.
						</p>
					{:else}
						<p class="text-sm text-[var(--text-muted)]">
							The pool deadline has passed. Bets cannot be added.
						</p>
					{/if}
				</section>
			{/if}
		{/if}
	{/if}
</div>
