<script lang="ts">
	import { tick } from 'svelte';
	import { inputClass, submitClass } from '#lib/form.ts';

	let { inviteUrl }: { inviteUrl: string } = $props();
	let status = $state<'idle' | 'copying' | 'copied' | 'failed'>('idle');
	let manualLink = $state<HTMLInputElement>();

	async function copyInviteLink() {
		if (status === 'copying') return;
		status = 'copying';
		try {
			await navigator.clipboard.writeText(inviteUrl);
			status = 'copied';
		} catch {
			status = 'failed';
			await tick();
			manualLink?.focus();
			manualLink?.select();
		}
	}
</script>

<section
	aria-label="Pool created"
	class="mt-6 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 sm:p-5"
>
	<p role="status" class="text-sm font-bold text-[var(--accent)]">Your unlisted pool is ready.</p>
	<p class="mt-1 text-sm text-[var(--text)]">Share the link with friends so they can request to join while the pool is open.</p>

	<div class="mt-3 flex flex-wrap items-center gap-3">
		<button type="button" class={submitClass} disabled={status === 'copying'} onclick={copyInviteLink}>
			{status === 'copying' ? 'Copying…' : 'Copy invite link'}
		</button>
		{#if status === 'copied'}
			<span role="status" class="text-sm font-semibold text-[var(--accent)]">Link copied.</span>
		{/if}
	</div>
	{#if status === 'failed'}
		<label class="mt-3 block text-sm text-[var(--text)]">
			<span role="alert">Could not copy the link. Copy it manually.</span>
			<input bind:this={manualLink} value={inviteUrl} readonly class={inputClass} />
		</label>
	{/if}
</section>
