<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { inputClass, labelClass, secondaryButtonClass, submitClass } from '#lib/form.ts';
	import { getWinningOutcome } from '#lib/pool.ts';
	import type { Bet, Pick } from '#lib/types.ts';

	let { bet }: { bet: Bet } = $props();
	let formEl = $state<HTMLFormElement | undefined>(undefined);
	let submitting = $state(false);
	let disablingConfirm = $state(false);
	let confirming = $state(false);
	let confirmSummary = $state('');
	let confirmDisabledLocally = $state(false);

	const isDecider = $derived(Boolean(page.data.user && page.data.user.id === page.data.pool?.decider.id));
	const closed = $derived(
		Boolean(page.data.pool && (page.data.pool.status === 'CLOSED' || page.data.pool.status === 'RESOLVED'))
	);
	const form = $derived(page.form?.action === 'resolve' && page.form.betId === bet.id ? page.form : null);
	const disableConfirmForm = $derived(
		page.form?.action === 'disableResolveConfirm' && page.form.betId === bet.id ? page.form : null
	);
	const winner = $derived(getWinningOutcome(bet));
	const isText = $derived(bet.answer_type === 'text');
	const answers = $derived((page.data.picks ?? []).filter((pick: Pick) => pick.bet_id === bet.id));
	const confirmBeforeResolution = $derived(
		!confirmDisabledLocally && (page.data.user?.confirm_before_resolution ?? true)
	);
	const disableConfirmFormId = $derived(`disable-resolve-confirm-${bet.id}`);

	function openConfirm() {
		if (!formEl?.reportValidity()) return;
		const data = new FormData(formEl);
		if (isText) {
			let correct = 0;
			let incorrect = 0;
			for (const [key, value] of data.entries()) {
				if (!key.startsWith('judgement:')) continue;
				if (value === 'correct') correct += 1;
				else if (value === 'incorrect') incorrect += 1;
			}
			confirmSummary = `${correct} correct, ${incorrect} incorrect. Resolve?`;
		} else {
			const winningId = String(data.get('winning_outcome_id') ?? '');
			const label = bet.options.find((option) => option.id === winningId)?.label ?? '';
			confirmSummary = `${label} wins. Resolve?`;
		}
		confirming = true;
	}
</script>

{#if winner}
	<p class="mt-5 border-t border-[var(--border)] pt-4 text-sm text-[var(--text-muted)]" role="status">
		Resolved — winning outcome: <strong class="text-[var(--accent)]">{winner.label}</strong>
	</p>
{:else if bet.resolution?.type === 'text'}
	<p class="mt-5 border-t border-[var(--border)] pt-4 text-sm font-semibold text-[var(--accent)]" role="status">
		Resolved
	</p>
{:else if isDecider && closed && (!isText || !page.data.pickLoadError)}
	<form
		bind:this={formEl}
		method="POST"
		action="?/resolve"
		class="mt-5 space-y-3 border-t border-[var(--border)] pt-4"
		use:enhance={() => {
			submitting = true;
			return async ({ update, result }) => {
				try {
					await update();
					if (result.type === 'failure') await invalidateAll();
				} finally {
					submitting = false;
					confirming = false;
				}
			};
		}}
	>
		<input type="hidden" name="bet_id" value={bet.id} />
		{#if form?.error}
			<p role="alert" class="text-sm text-[var(--danger)]">{form.error}</p>
		{/if}
		{#if disableConfirmForm?.error}
			<p role="alert" class="text-sm text-[var(--danger)]">{disableConfirmForm.error}</p>
		{/if}
		{#if isText}
			<input type="hidden" name="resolution_type" value="text" />
			{#if answers.length > 0}
				<fieldset class="space-y-3">
					<legend class={labelClass}>Classify each answer</legend>
					{#each answers as pick (pick.id)}
						<label class="block text-sm text-[var(--text)] wrap-anywhere">
							<strong>{pick.user.name}</strong> — <span class="text-[var(--text-muted)]">{pick.answer_text}</span>
							<select
								name={`judgement:${pick.id}`}
								required
								class={inputClass}
								onchange={() => (confirming = false)}
							>
								<option value="">Select a judgement</option>
								<option value="correct" selected={form?.judgements?.[pick.id] === true}>Correct</option>
								<option value="incorrect" selected={form?.judgements?.[pick.id] === false}>Incorrect</option>
							</select>
						</label>
					{/each}
				</fieldset>
			{/if}
			<p class="text-sm text-[var(--text-muted)]">
				Confirming finalizes the Resolution. Signed-in Users can see the judgements.
			</p>
		{:else}
			<label for={`winner-${bet.id}`} class={labelClass}>Winning outcome</label>
			<select
				id={`winner-${bet.id}`}
				name="winning_outcome_id"
				required
				class={inputClass}
				onchange={() => (confirming = false)}
			>
				<option value="">Select the winner</option>
				{#each bet.options as option (option.id)}
					<option value={option.id} selected={form?.winningOutcomeId === option.id}>{option.label}</option>
				{/each}
			</select>
		{/if}
		{#if confirming && confirmBeforeResolution}
			<div
				class="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-sm"
				role="region"
				aria-label="Confirm resolution"
			>
				<p class="text-[var(--text)]">{confirmSummary}</p>
				<div class="flex flex-wrap items-center gap-2">
					<button type="submit" disabled={submitting || disablingConfirm} class={submitClass}>
						{submitting ? 'Resolving…' : 'Yes'}
					</button>
					<button
						type="button"
						disabled={submitting || disablingConfirm}
						class={secondaryButtonClass}
						onclick={() => (confirming = false)}
					>
						Cancel
					</button>
					<button
						type="submit"
						form={disableConfirmFormId}
						disabled={submitting || disablingConfirm}
						class="ml-auto cursor-pointer text-xs text-[var(--text-muted)] underline decoration-[var(--border-strong)] underline-offset-2 transition hover:text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-50"
					>
						{disablingConfirm ? 'Saving…' : "Don't ask again"}
					</button>
				</div>
			</div>
		{:else if confirmBeforeResolution}
			<button type="button" disabled={submitting} class={submitClass} onclick={openConfirm}>
				{isText ? 'Confirm resolution' : 'Resolve bet'}
			</button>
		{:else}
			<button type="submit" disabled={submitting} class={submitClass}>
				{submitting ? 'Resolving…' : isText ? 'Confirm resolution' : 'Resolve bet'}
			</button>
		{/if}
	</form>
	<form
		id={disableConfirmFormId}
		method="POST"
		action="?/disableResolveConfirm"
		class="hidden"
		use:enhance={() => {
			disablingConfirm = true;
			return async ({ update, result }) => {
				try {
					if (result.type === 'success') {
						confirmDisabledLocally = true;
						confirming = false;
					}
					await update({ reset: false });
				} finally {
					disablingConfirm = false;
				}
			};
		}}
	>
		<input type="hidden" name="bet_id" value={bet.id} />
	</form>
{:else if form?.error}
	<!-- The reload after a failed resolve can show that this User is no longer the decider. -->
	<p role="alert" class="mt-5 border-t border-[var(--border)] pt-4 text-sm text-[var(--danger)]">{form.error}</p>
{/if}

{#if bet.resolution && form?.error}
	<p role="alert" class="mt-3 text-sm text-[var(--danger)]">{form.error}</p>
{/if}
