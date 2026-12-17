<script lang="ts">
	import { formatDeadline, formatTimeLeft, initials, isClosingSoon } from '../format';
	import type { PoolSummary } from '../types';
	import LocalTime from './LocalTime.svelte';
	import StatusBadge from './StatusBadge.svelte';

	let {
		pool,
		featured = false
	}: {
		pool: PoolSummary;
		featured?: boolean;
	} = $props();

	let hydrated = $state(false);
	$effect(() => {
		hydrated = true;
	});

	const acceptsPicks = $derived(pool.status === 'OPEN');
	const isClosed = $derived(pool.status === 'CLOSED' || pool.status === 'RESOLVED');
	const needsResolution = $derived((pool.awaiting_resolution_count ?? 0) > 0);
	const closingSoon = $derived(hydrated && pool.status === 'OPEN' && isClosingSoon(pool.deadline));
	const timeLeft = $derived(hydrated && !isClosed ? formatTimeLeft(pool.deadline) : null);
	const deadlineTitle = $derived(hydrated ? `Deadline ${formatDeadline(pool.deadline)}` : undefined);

	const avatarPalette = [
		'bg-[#c6ff33] text-[#0d1014]',
		'bg-[#8b5cf6] text-white',
		'bg-[#10b981] text-[#06221a]',
		'bg-[#38bdf8] text-[#082032]',
		'bg-[#f59e0b] text-[#1c1304]',
		'bg-[#ec4899] text-white'
	];

	function avatarColor(name: string): string {
		let hash = 0;
		for (let i = 0; i < name.length; i++) {
			hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
		}
		return avatarPalette[hash % avatarPalette.length];
	}
</script>

{#snippet deadlineDisplay(withIcon: boolean)}
	{#if !isClosed}
		<span
			title={deadlineTitle}
			class={[
				'inline-flex items-center gap-1.5 font-medium',
				closingSoon || pool.status === 'LOCKED' ? 'text-[var(--warn)]' : 'text-[var(--accent)]'
			]}
		>
			{#if withIcon}
				<svg
					viewBox="0 0 16 16"
					class="h-3.5 w-3.5 shrink-0"
					fill="none"
					stroke="currentColor"
					stroke-width="1.6"
					aria-hidden="true"
				>
					<circle cx="8" cy="8" r="6" />
					<path d="M8 4.8V8l2.2 1.4" stroke-linecap="round" stroke-linejoin="round" />
				</svg>
			{/if}
			<span>{#if timeLeft}{timeLeft}{:else}<LocalTime iso={pool.deadline} />{/if}</span>
		</span>
	{:else}
		<span title={deadlineTitle} class="text-[var(--text-subtle)]">
			Closed <LocalTime iso={pool.deadline} variant="short" />
		</span>
	{/if}
{/snippet}

{#if featured}
	<div
		class={[
			'group relative hidden rounded-xl border bg-[var(--surface-2)]/70 p-5 transition hover:border-[var(--border-strong)] lg:block',
			acceptsPicks ? 'border-[var(--border)]' : 'border-dashed border-[var(--border-strong)]'
		]}
	>
		<div class="flex items-center justify-between gap-3">
			<span class="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-subtle)]">
				Featured pool
			</span>
			<div class="flex flex-wrap items-center gap-1.5">
				<StatusBadge status={pool.status} {closingSoon} />
				{#if needsResolution}
					<span
						class="inline-flex shrink-0 items-center rounded-full border border-[var(--warn-border)] bg-[var(--warn-soft)] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--warn)]"
					>
						Needs resolution
					</span>
				{/if}
			</div>
		</div>

		<p dir="auto" class="mt-3 text-lg font-bold tracking-tight text-[var(--text)]">
			<a
				href={`/pools/${pool.id}`}
				aria-label={`Featured pool: ${pool.name}`}
				class="transition-colors after:absolute after:inset-0 group-hover:text-[var(--accent)] focus:outline-none"
			>
				{pool.name}
			</a>
		</p>

		<div class="mt-4 flex items-center justify-between gap-3 font-mono text-xs">
			{@render deadlineDisplay(false)}
			<span class="text-[var(--text-muted)]">
				{pool.bet_count} {pool.bet_count === 1 ? 'bet' : 'bets'} · by {pool.creator.name}
			</span>
		</div>
	</div>
{:else}
	<article
		class={[
			'group relative flex flex-col justify-between rounded-2xl border p-5 transition duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]/60',
			acceptsPicks ? 'border-[var(--border)] bg-[var(--surface)]' : 'border-dashed border-[var(--border-strong)] bg-[var(--surface-2)]'
		]}
	>
		<div>
			<div class="flex flex-row-reverse items-start justify-between gap-3 sm:flex-col sm:items-start sm:gap-2.5">
				<div class="flex flex-wrap items-center gap-1.5">
					<StatusBadge status={pool.status} {closingSoon} />
					{#if needsResolution}
						<span
							class="inline-flex shrink-0 items-center rounded-full border border-[var(--warn-border)] bg-[var(--warn-soft)] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--warn)]"
						>
							Needs resolution
						</span>
					{/if}
				</div>
				<h2
					dir="auto"
					class="text-base font-bold leading-snug tracking-tight text-[var(--text)] sm:text-lg"
				>
					<a
						href={`/pools/${pool.id}`}
						class="transition-colors after:absolute after:inset-0 group-hover:text-[var(--accent)] focus:outline-none"
					>
						{pool.name}
					</a>
				</h2>
			</div>

			{#if pool.description}
				<p dir="auto" class="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--text-muted)]">
					{pool.description}
				</p>
			{/if}
		</div>

		<div class="mt-5">
			<div class="flex items-center justify-between gap-3 font-mono text-xs">
				{@render deadlineDisplay(true)}

				<span class="shrink-0 text-[var(--text-muted)]">
					{pool.bet_count} {pool.bet_count === 1 ? 'bet' : 'bets'}
				</span>
			</div>

			<div class="mt-3.5 flex items-center justify-between gap-3 border-t border-[var(--border)]/70 pt-3">
				<div class="flex min-w-0 items-center gap-2">
					<span
						aria-hidden="true"
						class={[
							'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold',
							avatarColor(pool.creator.name)
						]}
					>
						{initials(pool.creator.name)}
					</span>
					<span dir="auto" class="truncate text-xs text-[var(--text-subtle)]">
						by {pool.creator.name}
					</span>
					{#if !pool.listed}
						<span
							class="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)]"
						>
							Unlisted
						</span>
					{/if}
					{#if pool.membership === 'requested'}
						<span
							class="shrink-0 rounded-full border border-[var(--warn-border)] bg-[var(--warn-soft)] px-2 py-0.5 font-mono text-[10px] text-[var(--warn)]"
						>
							Pending
						</span>
					{/if}
				</div>

				<a
					href={`/pools/${pool.id}`}
					class="relative z-10 shrink-0 font-mono text-[11px] font-semibold text-[var(--text-muted)] transition group-hover:text-[var(--accent)] hover:text-[var(--accent)]"
				>
					{acceptsPicks ? 'Open pool' : 'View pool'}
				</a>
			</div>
		</div>
	</article>
{/if}
