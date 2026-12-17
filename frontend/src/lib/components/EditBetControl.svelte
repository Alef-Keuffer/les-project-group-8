<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import BetAnswerTypeInput from '#lib/components/BetAnswerTypeInput.svelte';
	import type { BetFormState } from '#lib/components/BetForm.svelte';
	import BetOptionsInput, { type OptionRow } from '#lib/components/BetOptionsInput.svelte';
	import BetPresentationInput from '#lib/components/BetPresentationInput.svelte';
	import BetStatementInput from '#lib/components/BetStatementInput.svelte';
	import { enhanceReloadOnFailure } from '#lib/components/enhance.ts';
	import { secondaryButtonClass, submitClass } from '#lib/form.ts';
	import type { AnswerType, Bet, BetPresentation, PoolStatus } from '#lib/types.ts';

	// The Creator's edit control before the deadline (US50, US46), folded until wanted.
	// Follows ManagePool (US49) and DeleteBetControl (US51): derives creator & form from page state
	// and reloads on failure so a Bet that closed or gained Picks in the meantime shows its new state.
	let { bet, poolStatus }: { bet: Bet; poolStatus: PoolStatus } = $props();

	let editing = $state(false);
	let submitting = $state(false);
	let nextKey = 0;

	const isCreator = $derived(Boolean(page.data.user && page.data.user.id === page.data.pool?.creator.id));
	const poolLocked = $derived(poolStatus === 'LOCKED');
	const canEdit = $derived(isCreator && !bet.resolution && (poolStatus === 'OPEN' || poolLocked));
	const editForm = $derived<BetFormState | null>(
		page.form?.action === 'updateBet' && page.form.betId === bet.id ? (page.form as BetFormState) : null
	);
	const pickCount = $derived(bet.pick_count ?? 0);
	const structureLocked = $derived(pickCount > 0 || poolLocked);
	const idPrefix = $derived(`edit-bet-${bet.id}`);

	function rowsFrom(labels?: string[]): OptionRow[] {
		return (labels?.length ? labels : ['', '']).map((value) => ({ key: nextKey++, value }));
	}

	function initialOptions(currentBet: Bet, currentForm: BetFormState | null): string[] {
		if (structureLocked) return currentBet.options.map((option) => option.label);
		if (currentForm?.values?.options) return currentForm.values.options;
		return currentBet.options.map((option) => option.label);
	}

	function initialAnswerType(currentBet: Bet, currentForm: BetFormState | null): AnswerType {
		if (structureLocked) return currentBet.answer_type;
		if (currentForm?.values?.answer_type === 'text') return 'text';
		if (currentForm?.values?.answer_type === 'choice') return 'choice';
		return currentBet.answer_type;
	}

	function initialPresentation(currentBet: Bet, currentForm: BetFormState | null): BetPresentation {
		if (currentForm?.values?.presentation === 'dropdown') return 'dropdown';
		if (currentForm?.values?.presentation === 'radio') return 'radio';
		return currentBet.presentation;
	}

	// svelte-ignore state_referenced_locally
	let optionRows = $state<OptionRow[]>(rowsFrom(initialOptions(bet, editForm)));
	// svelte-ignore state_referenced_locally
	let answerType = $state<AnswerType>(initialAnswerType(bet, editForm));
	// svelte-ignore state_referenced_locally
	let presentation = $state<BetPresentation>(initialPresentation(bet, editForm));

	const statementValue = $derived(editForm?.values?.statement ?? bet.statement);

	$effect(() => {
		optionRows = rowsFrom(initialOptions(bet, editForm));
		answerType = initialAnswerType(bet, editForm);
		presentation = initialPresentation(bet, editForm);
	});

	const submitEdit = enhanceReloadOnFailure(
		(value) => (submitting = value),
		() => (editing = false)
	);
</script>

{#if canEdit}
	<div class="mt-3">
		<button
			type="button"
			class={secondaryButtonClass}
			aria-expanded={editing}
			aria-controls={idPrefix}
			onclick={() => (editing = !editing)}
		>
			Edit
		</button>
	</div>
{/if}

{#if isCreator && editForm?.saved && !editing}
	<p role="status" class="mt-4 text-sm font-semibold text-[var(--accent)]">Changes saved.</p>
{/if}

{#if canEdit && editing}
	<div id={idPrefix} class="mt-4 border-t border-[var(--border)] pt-4">
		<form method="POST" action="?/updateBet" class="space-y-5" use:enhance={submitEdit}>
			<input type="hidden" name="bet_id" value={bet.id} />
			{#if structureLocked}
				<input type="hidden" name="structure_locked" value="1" />
			{/if}

			{#if editForm?.error}
				<p
					role="alert"
					class="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
				>
					{editForm.error}
				</p>
			{/if}

			{#if structureLocked}
				<p class="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-sm text-[var(--text-muted)]">
					{pickCount > 0 ? `${pickCount} ${pickCount === 1 ? 'pick' : 'picks'} so far.` : 'Picks are locked.'}
					{answerType === 'choice'
						? 'Only the statement and presentation can change.'
						: 'Only the statement can change.'}
				</p>
			{/if}

			<BetStatementInput
				id={`${idPrefix}-statement`}
				value={statementValue}
				error={editForm?.fields?.statement}
			/>

			<BetAnswerTypeInput bind:value={answerType} disabled={structureLocked} error={editForm?.fields?.answer_type} />

			{#if answerType === 'text'}
				<p class="border-t border-[var(--border)] pt-5 text-sm text-[var(--text-muted)]">
					Participants type their own answer, up to 500 characters. Free-text bets cannot be resolved yet.
				</p>
			{:else}
				<BetOptionsInput
					{idPrefix}
					bind:rows={optionRows}
					disabled={structureLocked}
					error={editForm?.fields?.options}
					onAdd={() => optionRows.push({ key: nextKey++, value: '' })}
				/>

				<BetPresentationInput bind:value={presentation} error={editForm?.fields?.presentation} />
			{/if}

			<div class="flex flex-wrap gap-3">
				<button type="submit" disabled={submitting} class={submitClass}>
					{submitting ? 'Saving…' : 'Save changes'}
				</button>
				<button type="button" class={secondaryButtonClass} onclick={() => (editing = false)}>
					Cancel
				</button>
			</div>
		</form>
	</div>
{/if}
