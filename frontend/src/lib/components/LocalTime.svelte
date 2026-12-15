<script lang="ts">
	import { formatDeadline, formatShortDate } from '#lib/format.ts';

	let {
		iso,
		variant = 'full'
	}: {
		iso: string;
		variant?: 'full' | 'short';
	} = $props();

	let hydrated = $state(false);
	$effect(() => {
		hydrated = true;
	});

	const formatted = $derived(
		hydrated ? (variant === 'short' ? formatShortDate(iso) : formatDeadline(iso)) : ''
	);
</script>

<time datetime={iso}>{#if hydrated}{formatted}{/if}</time>
