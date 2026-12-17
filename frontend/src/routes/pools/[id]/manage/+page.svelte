<script lang="ts">
	import { page } from '$app/state';
	import LocalTime from '#lib/components/LocalTime.svelte';
	import ManagePool from '#lib/components/ManagePool.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import { pageTitle } from '#lib/site.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>{pageTitle('Manage pool', data.pool?.name)}</title>
</svelte:head>

<div class="mx-auto max-w-3xl">
	<a
		href={`/pools/${page.params.id}`}
		class="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--text-muted)] transition hover:text-[var(--text)]"
	>
		← Back to pool
	</a>

	{#if data.loadError}
		<p role="alert" class="mt-6 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
			Could not load the pool: {data.loadError}
		</p>
	{:else if data.pool}
		{@const pool = data.pool}
		<header class="mt-4 flex flex-wrap items-start justify-between gap-4">
			<div>
				<p dir="auto" class="text-sm text-[var(--text-muted)]">{pool.name}</p>
				<h1 class="mt-1 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">Manage pool</h1>
				<p class="mt-2 font-mono text-xs text-[var(--text-muted)]">Deadline <LocalTime iso={pool.deadline} /></p>
			</div>
			<StatusBadge status={pool.status} />
		</header>

		<ManagePool
			name={pool.name}
			description={pool.description}
			listed={pool.listed}
			deadline={pool.deadline}
			lockAt={pool.lock_at}
			pickVisibility={pool.pick_visibility}
			revealAt={pool.reveal_at}
			status={pool.status}
			canDelete={pool.can_delete}
			awaitingResolutionCount={pool.awaiting_resolution_count ?? 0}
			hasUnrevealedClosedBets={(pool.status === 'CLOSED' || pool.status === 'RESOLVED') &&
				pool.bets.some((bet) => !bet.revealed)}
			{form}
		/>
	{/if}
</div>
