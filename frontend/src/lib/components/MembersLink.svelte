<script lang="ts">
	// Every reader's way to the Members page (US38); the Creator's badge counts pending Join requests (US35).
	let { poolId, pending = 0 }: { poolId: string; pending?: number } = $props();
	const label = $derived(
		pending === 0 ? 'Members' : `Members, ${pending} pending join request${pending === 1 ? '' : 's'}`
	);
</script>

<a
	href={`/pools/${poolId}/members`}
	aria-label={label}
	title="Members"
	class="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)]"
>
	<svg aria-hidden="true" viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
		<circle cx="9" cy="7" r="4" />
		<path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2" />
		<path d="M16 3.13a4 4 0 0 1 0 7.75M22 21v-2a4 4 0 0 0-3-3.87" />
	</svg>
	{#if pending > 0}
		<span
			aria-hidden="true"
			class="absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-[var(--accent)] px-1 text-center font-mono text-[10px] font-bold leading-4 text-[var(--accent-fg)]"
			>{pending}</span
		>
	{/if}
</a>
