<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import { enhanceReloadOnFailure } from '#lib/components/enhance.ts';
	import { secondaryButtonClass } from '#lib/form.ts';
	import type { Bet } from '#lib/types.ts';

	// The Creator's per-Bet "Lock picks now" and "Close picking now" (US47, AC 47.6).
	// Follows the Pool's buttons in ManagePool and reads the Creator and form like DeleteBetControl.
	let { bet }: { bet: Bet } = $props();

	let confirming = $state<'lock' | 'close' | null>(null);
	let submitting = $state(false);
	let lockButton = $state<HTMLButtonElement>();
	let closeButton = $state<HTMLButtonElement>();
	const isCreator = $derived(Boolean(page.data.user && page.data.user.id === page.data.pool?.creator.id));
	// The Bet's own phase decides, not the Pool's (ADR 0016).
	const canLock = $derived(isCreator && !bet.resolution && bet.status === 'OPEN');
	const canClose = $derived(isCreator && !bet.resolution && (bet.status === 'OPEN' || bet.status === 'LOCKED'));
	const form = $derived(
		(page.form?.action === 'lockBet' || page.form?.action === 'closeBet') && page.form.betId === bet.id ? page.form : null
	);
	const actionClass = `${secondaryButtonClass} aria-expanded:border-[var(--accent-border)] aria-expanded:bg-[var(--accent-soft)]`;
	const confirmClass = 'mt-3 space-y-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-4 text-sm';

	// A refusal reloads the Pool, so a Bet locked or closed in the meantime shows its live state.
	const submit = enhanceReloadOnFailure((value) => (submitting = value), () => (confirming = null));

	async function cancel() {
		const trigger = confirming === 'lock' ? lockButton : closeButton;
		confirming = null;
		await tick();
		trigger?.focus();
	}

	function dismissOnFocusOut(event: FocusEvent) {
		const next = event.relatedTarget;
		if (confirming && !submitting && (!(next instanceof Node) || !(event.currentTarget as HTMLElement).contains(next))) {
			confirming = null;
		}
	}

	function dismissOnEscape(event: KeyboardEvent) {
		if (event.key === 'Escape' && confirming && !submitting) {
			event.preventDefault();
			void cancel();
		}
	}
</script>

<svelte:window onkeydown={dismissOnEscape} />

{#if form?.error}
	<p role="alert" class="mt-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger)]">
		{form.error}
	</p>
{/if}
{#if canClose}
	<div onfocusout={dismissOnFocusOut}>
		<div class="mt-4 flex flex-wrap gap-2">
			{#if canLock}
				<button
					type="button"
					class={actionClass}
					bind:this={lockButton}
					aria-expanded={confirming === 'lock'}
					aria-controls={confirming === 'lock' ? `confirm-lock-bet-${bet.id}` : undefined}
					disabled={submitting}
					onclick={() => (confirming = confirming === 'lock' ? null : 'lock')}>Lock picks now</button
				>
			{/if}
			<button
				type="button"
				class={actionClass}
				bind:this={closeButton}
				aria-expanded={confirming === 'close'}
				aria-controls={confirming === 'close' ? `confirm-close-bet-${bet.id}` : undefined}
				disabled={submitting}
				onclick={() => (confirming = confirming === 'close' ? null : 'close')}>Close picking now</button
			>
		</div>
		{#if canLock && confirming === 'lock'}
			<form
				id={`confirm-lock-bet-${bet.id}`}
				method="POST"
				action="?/lockBet"
				use:enhance={submit}
				class={confirmClass}
				aria-label="Lock picks on this bet now?"
			>
				<input type="hidden" name="bet_id" value={bet.id} />
				<p class="text-[var(--text)]">
					Picks on this bet lock now. The pool's other bets don't change.
				</p>
				<span class="flex gap-2">
					<button type="submit" disabled={submitting} class={secondaryButtonClass}>Confirm lock</button>
					<button type="button" class={secondaryButtonClass} disabled={submitting} onclick={cancel}>Cancel</button>
				</span>
			</form>
		{:else if confirming === 'close'}
			<form
				id={`confirm-close-bet-${bet.id}`}
				method="POST"
				action="?/closeBet"
				use:enhance={submit}
				class={confirmClass}
				aria-label="Close picking on this bet now?"
			>
				<input type="hidden" name="bet_id" value={bet.id} />
				<p class="text-[var(--text)]">
					Picking on this bet closes now. A closed bet never reopens; the pool's other bets don't change.
				</p>
				<span class="flex gap-2">
					<button type="submit" disabled={submitting} class={secondaryButtonClass}>Confirm close</button>
					<button type="button" class={secondaryButtonClass} disabled={submitting} onclick={cancel}>Cancel</button>
				</span>
			</form>
		{/if}
	</div>
{/if}
