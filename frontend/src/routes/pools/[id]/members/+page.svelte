<script lang="ts">
	import { page } from '$app/state';
	import FormerMembers from '#lib/components/FormerMembers.svelte';
	import JoinRequests from '#lib/components/JoinRequests.svelte';
	import MembersPanel from '#lib/components/MembersPanel.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import { pageTitle } from '#lib/site.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const poolId = $derived(data.pool?.id ?? page.params.id);
	const poolHref = $derived(poolId ? `/pools/${poolId}` : '/');
</script>

<svelte:head>
	<title>{pageTitle('Members', data.pool?.name)}</title>
</svelte:head>

<div class="mx-auto max-w-3xl">
	<a
		href={poolHref}
		class="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--text-muted)] transition hover:text-[var(--text)]"
	>
		← Back to pool
	</a>

	{#if data.loadError}
		<p
			role="alert"
			class="mt-6 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
		>
			Could not load the members: {data.loadError}
		</p>
	{:else if data.pool}
		{@const pool = data.pool}
		<div class="mt-4 flex items-start justify-between gap-4">
			<div>
				<p class="font-mono text-[11px] uppercase tracking-wider text-[var(--text-subtle)]">{pool.name}</p>
				<h1 class="mt-1 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">Members</h1>
			</div>
			<StatusBadge status={pool.status} />
		</div>
		<div class="mt-8 space-y-10">
			{#if data.manageError}
				<p
					role="alert"
					class="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
				>
					Could not load join requests and former members: {data.manageError}
				</p>
			{:else if data.isCreator}
				<JoinRequests requests={data.joinRequests} poolStatus={pool.status} {form} />
			{/if}
			<MembersPanel members={pool.members} creatorId={pool.creator.id} canManage={data.isCreator} {form} />
			{#if data.isCreator && !data.manageError}
				<FormerMembers formerMembers={data.formerMembers} {form} />
			{/if}
		</div>
	{/if}
</div>
