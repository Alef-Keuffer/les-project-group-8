<script lang="ts">
	import PoolChooser from '#lib/components/PoolChooser.svelte';
	import RecordFigures from '#lib/components/RecordFigures.svelte';
	import RecordFilters from '#lib/components/RecordFilters.svelte';
	import { secondaryButtonClass } from '#lib/form.ts';
	import { recordHref } from '#lib/record.ts';
	import { pageTitle } from '#lib/site.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const poolCount = $derived(data.record?.pools.length ?? 0);
</script>

<svelte:head>
	<title>{pageTitle(data.subject ? `${data.subject.name}'s record` : 'Record')}</title>
</svelte:head>

<div class="mx-auto max-w-3xl">
	<a
		href="/"
		class="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--text-muted)] transition hover:text-[var(--text)]"
	>
		← Back to pools
	</a>

	{#if data.loadError || !data.subject}
		<p
			role="alert"
			class="mt-6 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
		>
			Could not load the record: {data.loadError}
		</p>
	{:else}
		{@const subject = data.subject}
		<div class="mt-4 flex items-start justify-between gap-4">
			<div class="min-w-0">
				<p class="font-mono text-[10px] uppercase tracking-wider text-[var(--text-subtle)]">
					{data.isOwn ? 'Your record' : 'Record'}
				</p>
				<h1 class="mt-1 text-2xl font-bold tracking-tight text-[var(--text)] wrap-anywhere sm:text-3xl">
					{subject.name}
				</h1>
			</div>
			{#if data.isOwn}
				<a href="/account" class="shrink-0 {secondaryButtonClass}">Edit account</a>
			{/if}
		</div>

		{#if data.filter}
			<RecordFilters userId={subject.id} filter={data.filter} />
		{/if}

		{#if data.recordError}
			<p
				role="alert"
				class="mt-6 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
			>
				{data.recordError}
			</p>
		{:else if data.record}
			<RecordFigures record={data.record} />
		{:else}
			<p
				role="status"
				class="mt-6 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)]/50 p-6 text-sm text-[var(--text-muted)]"
			>
				{#if data.filter === 'listed'}
					{subject.name} has no listed Pools to show yet.
				{:else if data.filter === 'together'}
					You have not played a Pool with {subject.name} yet.
				{:else}
					{data.isOwn ? 'You have' : `${subject.name} has`} no Pools to show yet. A Pool shows here once its
					deadline has passed, if {data.isOwn ? 'you have' : 'they have'} a pick in it.
				{/if}
			</p>
		{/if}

		{#if data.record || data.narrowed}
			<section class="mt-8" aria-labelledby="pools-heading">
				<div class="flex items-baseline justify-between gap-4">
					<h2 id="pools-heading" class="text-xl font-bold tracking-tight text-[var(--text)]">
						{data.record ? `Over ${poolCount} ${poolCount === 1 ? 'Pool' : 'Pools'}` : 'Pools'}
					</h2>
					{#if data.narrowed}
						<a
							href={recordHref(subject.id, data.filter ?? 'all')}
							class="font-mono text-xs font-semibold text-[var(--accent)] hover:underline">Back to all</a
						>
					{/if}
				</div>
				{#if data.record}
					<ul class="mt-3 flex flex-wrap gap-2">
						{#each data.record.pools as pool (pool.id)}
							<li>
								<a
									href="/pools/{pool.id}"
									class="block rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-sm text-[var(--text)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)]"
									>{pool.name}</a
								>
							</li>
						{/each}
					</ul>
				{/if}
				{#if data.pools.length > 0}
					<PoolChooser pools={data.pools} selected={data.selectedPoolIds} filter={data.filter ?? 'all'} />
				{/if}
			</section>
		{/if}
	{/if}
</div>
