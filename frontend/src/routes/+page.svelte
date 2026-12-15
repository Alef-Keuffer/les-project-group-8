<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import PoolCard from '#lib/components/PoolCard.svelte';
	import PoolFilters, { type PoolSort } from '#lib/components/PoolFilters.svelte';
	import {
		countPoolStatuses,
		filterPoolsByRole,
		filterPoolsByStatus,
		homeHref,
		homeQuery
	} from '#lib/poolQuery.ts';
	import { pageTitle } from '#lib/site.ts';
	import type { PoolQuery } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let search = $state('');
	let sort = $state<PoolSort>('default');

	const currentUrl = $derived(page.shallow?.url ?? page.url);
	const activeQuery = $derived(homeQuery(currentUrl.searchParams, data.hasUser));
	const rolePools = $derived(
		activeQuery.scope === 'mine'
			? filterPoolsByRole(data.pools, activeQuery.role, data.user?.id ?? null)
			: data.pools
	);
	const counts = $derived(data.loadError ? null : countPoolStatuses(rolePools));
	const statusAndRolePools = $derived(filterPoolsByStatus(rolePools, activeQuery.status));

	function handleFilter(change: Partial<PoolQuery>) {
		const href = homeHref(activeQuery, change);
		if (href === `${currentUrl.pathname}${currentUrl.search}`) return;
		void goto(href, { shallow: true });
	}

	const visiblePools = $derived.by(() => {
		const term = search.trim().toLowerCase();
		const list = term
			? statusAndRolePools.filter(
					(pool) =>
						pool.name.toLowerCase().includes(term) ||
						pool.description.toLowerCase().includes(term) ||
						pool.creator.name.toLowerCase().includes(term)
				)
			: [...statusAndRolePools];

		if (sort === 'default') {
			return list;
		}

		list.sort((a, b) => {
			if (sort === 'bets-desc') {
				return b.bet_count - a.bet_count;
			}
			if (sort === 'name-asc') {
				return a.name.localeCompare(b.name);
			}
			const timeA = new Date(a.deadline).getTime();
			const timeB = new Date(b.deadline).getTime();
			if (sort === 'deadline-desc') {
				return timeB - timeA;
			}
			// deadline-asc: open pools soonest first, then closed/resolved pools most recent first.
			const aOpen = a.status === 'OPEN' || a.status === 'LOCKED';
			const bOpen = b.status === 'OPEN' || b.status === 'LOCKED';
			if (aOpen !== bOpen) {
				return aOpen ? -1 : 1;
			}
			return aOpen ? timeA - timeB : timeB - timeA;
		});

		return list;
	});

	const featured = $derived(data.featuredPool);
</script>

<svelte:head>
	<title>{pageTitle('Pools')}</title>
</svelte:head>

<section
	aria-label="Hero"
	class="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 lg:p-10"
>
	<div class="grid items-center gap-8 lg:grid-cols-[1.25fr_0.95fr]">
		<div>
			<h1 class="text-3xl font-bold tracking-tight text-[var(--text)] sm:text-4xl lg:text-[2.6rem] lg:leading-[1.1]">
				Call it before it happens.
			</h1>
			<p class="mt-3 max-w-xl text-sm leading-relaxed text-[var(--text-muted)] sm:text-[15px]">
				Friendly, zero-stakes prediction pools for matchdays, award nights, and team rivalries. Lock in
				your picks before the clock hits zero.
			</p>
			<div class="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center">
				<a
					href="/pools/new"
					class="inline-flex items-center justify-center rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)]"
				>
					Create a pool
				</a>
				<a
					href="#pools-list"
					class="inline-flex items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-5 py-2.5 text-sm font-semibold text-[var(--text)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
				>
					Browse pools
				</a>
			</div>
		</div>

		{#if featured}
			<PoolCard pool={featured} featured />
		{/if}
	</div>
</section>

<section id="pools-list" aria-label="Pools list">
	<PoolFilters
		query={activeQuery}
		loggedIn={data.hasUser}
		showTabs={false}
		showControls={true}
		{counts}
		onFilter={handleFilter}
		bind:search
		bind:sort
	/>

	{#if data.loadError}
		<p
			role="alert"
			class="mt-6 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
		>
			Could not load pools: {data.loadError}
		</p>
	{:else if statusAndRolePools.length === 0}
		<div
			class="mt-8 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)]/50 p-10 text-center"
		>
			<p class="text-sm text-[var(--text-muted)]">
				{activeQuery.scope === 'mine'
					? 'No pools here yet. Create one, or ask to join one from Explore.'
					: 'No listed pools here yet.'}
			</p>
			<a
				href="/pools/new"
				class="mt-4 inline-flex rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)]"
			>
				+ Create a pool
			</a>
		</div>
	{:else if visiblePools.length === 0}
		<div
			class="mt-8 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)]/50 p-10 text-center"
		>
			<p class="text-sm text-[var(--text-muted)]">No pools match “{search.trim()}”.</p>
			<button
				type="button"
				onclick={() => (search = '')}
				class="mt-3 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text)] transition hover:bg-[var(--surface-hover)]"
			>
				Clear search
			</button>
		</div>
	{:else}
		<div class="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
			{#each visiblePools as pool (pool.id)}
				<PoolCard {pool} />
			{/each}
		</div>

		<p class="mt-6 font-mono text-xs text-[var(--text-subtle)]">
			{#if search.trim()}
				Showing {visiblePools.length} of {statusAndRolePools.length}
				{statusAndRolePools.length === 1 ? 'pool' : 'pools'}
			{:else}
				Showing {visiblePools.length} {visiblePools.length === 1 ? 'pool' : 'pools'}
			{/if}
		</p>
	{/if}
</section>
