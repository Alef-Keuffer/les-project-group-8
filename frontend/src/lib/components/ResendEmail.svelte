<script lang="ts">
	import Form from '#lib/components/Form.svelte';
	import { secondaryButtonClass } from '#lib/form.ts';

	// "Resend email" for a sign-up confirmation, on /signup and /login (US58, 58.5).
	let { email, resent = false }: { email: string; resent?: boolean } = $props();
</script>

<Form action="?/resend" class="mt-5 flex flex-wrap items-center gap-3">
	{#snippet children(submitting)}
		<input type="hidden" name="email" value={email} />
		<button type="submit" disabled={submitting} class={secondaryButtonClass}>
			{submitting ? 'Sending…' : 'Resend email'}
		</button>
		{#if resent}<p role="status" class="text-sm text-[var(--text-muted)]">We sent a new email.</p>{/if}
	{/snippet}
</Form>
