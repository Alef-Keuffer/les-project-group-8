<script lang="ts">
	import type { PoolStatus } from '../types';

	let {
		status,
		closingSoon = false
	}: {
		status: PoolStatus;
		closingSoon?: boolean;
	} = $props();

	const variant = $derived(
		status === 'RESOLVED'
			? 'resolved'
			: status === 'CLOSED'
				? 'closed'
				: status === 'LOCKED'
					? 'locked'
					: closingSoon
						? 'soon'
						: 'open'
	);

	const styles = {
		open: 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]',
		soon: 'border-[var(--warn-border)] bg-[var(--warn-soft)] text-[var(--warn)]',
		locked: 'border-[var(--warn-border)] bg-[var(--warn-soft)] text-[var(--warn)]',
		closed: 'border-[var(--border-strong)] bg-[var(--surface-2)] text-[var(--text-muted)]',
		resolved: 'border-[var(--resolved-border)] bg-[var(--resolved-soft)] text-[var(--resolved)]'
	} as const;

	const dotStyles = {
		open: 'bg-[var(--accent)]',
		soon: 'bg-[var(--warn)]',
		locked: 'bg-[var(--warn)]',
		closed: '',
		resolved: 'bg-[var(--resolved)]'
	} as const;

	const labels = {
		open: 'Open',
		soon: 'Closing soon',
		locked: 'Locked',
		closed: 'Closed',
		resolved: 'Resolved'
	} as const;
</script>

<span
	class={[
		'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider',
		styles[variant]
	]}
>
	{#if variant !== 'closed'}
		<span aria-hidden="true" class={['h-1.5 w-1.5 rounded-full', dotStyles[variant]]}></span>
	{/if}
	{labels[variant]}
</span>
