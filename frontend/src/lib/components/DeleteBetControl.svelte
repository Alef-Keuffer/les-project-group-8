<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import type { Bet } from '#lib/types.ts';

	let { bet }: { bet: Bet } = $props();
	let confirming = $state(false);
	let submitting = $state(false);
	let deleteButton = $state<HTMLButtonElement>();
	let cancelButton = $state<HTMLButtonElement>();
	const isCreator = $derived(Boolean(page.data.user && page.data.user.id === page.data.pool?.creator.id));
	const form = $derived(page.form?.action === 'deleteBet' && page.form.betId === bet.id ? page.form : null);

	async function toggleConfirmation(open: boolean) {
		confirming = open;
		await tick();
		(open ? cancelButton : deleteButton)?.focus();
	}
</script>

{#if form?.error}
	<p role="alert" class="mt-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger)]">
		{form.error}
	</p>
{/if}
{#if isCreator && !bet.resolution && bet.pick_count !== undefined}
	{#if confirming}
		<form
			method="POST"
			action="?/deleteBet"
			aria-label="Confirm bet deletion"
			class="mt-4 space-y-3 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] p-4"
			use:enhance={() => {
				submitting = true;
				return async ({ update, result }) => {
					try {
						await update();
						if (result.type === 'failure') await invalidateAll();
					} finally {
						submitting = false;
					}
				};
			}}
		>
			<input type="hidden" name="bet_id" value={bet.id} />
			<p class="text-sm text-[var(--text)]">
				This will delete the bet and {bet.pick_count} {bet.pick_count === 1 ? 'pick' : 'picks'}.
			</p>
			<div class="flex flex-wrap gap-3">
				<button
					type="submit"
					disabled={submitting}
					class="rounded-lg border border-[var(--danger-border)] px-3 py-2 text-sm font-semibold text-[var(--danger)] hover:underline disabled:opacity-50"
				>
					{submitting ? 'Deleting…' : 'Confirm deletion'}
				</button>
				<button
					type="button"
					bind:this={cancelButton}
					disabled={submitting}
					onclick={() => toggleConfirmation(false)}
					class="px-3 py-2 text-sm font-semibold text-[var(--text)] hover:underline disabled:opacity-50"
				>
					Cancel
				</button>
			</div>
		</form>
	{:else}
		<button
			type="button"
			bind:this={deleteButton}
			onclick={() => toggleConfirmation(true)}
			class="mt-4 text-sm font-semibold text-[var(--danger)] hover:underline"
		>
			Delete bet
		</button>
	{/if}
{/if}
