<script lang="ts">
	import { enhance } from '$app/forms';
	import type { Snippet } from 'svelte';

	// A POST form with the error banner on top; `children` is told whether it is submitting.
	let {
		error,
		action,
		class: className = '',
		children
	}: {
		error?: string;
		action?: string;
		class?: string;
		children: Snippet<[boolean]>;
	} = $props();

	let submitting = $state(false);
</script>

<form
	method="POST"
	{action}
	class={className}
	use:enhance={() => {
		submitting = true;
		return async ({ update }) => {
			await update();
			submitting = false;
		};
	}}
>
	{#if error}
		<p
			role="alert"
			class="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
		>
			{error}
		</p>
	{/if}

	{@render children(submitting)}
</form>
