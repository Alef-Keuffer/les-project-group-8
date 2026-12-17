<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { tick } from 'svelte';
	import BetPicks from '#lib/components/BetPicks.svelte';
	import BetPickingControl from '#lib/components/BetPickingControl.svelte';
	import DeleteBetControl from '#lib/components/DeleteBetControl.svelte';
	import EditBetControl from '#lib/components/EditBetControl.svelte';
	import LocalTime from '#lib/components/LocalTime.svelte';
	import ResolveControl from '#lib/components/ResolveControl.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import { choiceInputClass, inputClass, labelClass, secondaryButtonClass, submitClass } from '#lib/form.ts';
	import type { Bet, Pick, PoolStatus, UserSummary } from '#lib/types.ts';

	let {
		bet,
		poolStatus,
		pick,
		loggedIn,
		user,
		member = true,
		isCreator = false,
		loginHref,
		form = null
	}: {
		bet: Bet;
		poolStatus: PoolStatus;
		pick?: Pick;
		loggedIn: boolean;
		user: UserSummary | null;
		/** Only Members make Picks (US35); the Pool page offers Request to join. */
		member?: boolean;
		/** Only the Creator sees the "Awaiting resolution" cue (US54). */
		isCreator?: boolean;
		loginHref: string;
		form?: {
			error?: string;
			saved?: boolean;
			withdrawn?: boolean;
			outcomeId?: string;
			answerText?: string;
		} | null;
	} = $props();
	let submitting = $state(false);
	let withdrawing = $state(false);
	let choiceDraft = $state<string | null>(null);
	let choiceError = $state<string | null>(null);
	// The Bet's own phase governs its Picks and Resolution, not the Pool's (US47, ADR 0016).
	const status = $derived<PoolStatus>(bet.resolution ? 'RESOLVED' : bet.status);
	const awaitingResolution = $derived(isCreator && bet.status === 'CLOSED' && !bet.resolution);
	// A Bet with no times of its own follows the Pool and looks as before (AC 47.9).
	const ownTimes = $derived(bet.lock_at !== null || bet.deadline !== null);
	const locksBeforeClose = $derived(Date.parse(bet.effective_lock_at) < Date.parse(bet.effective_deadline));
	const selected = $derived(choiceDraft ?? form?.outcomeId ?? pick?.outcome_id ?? '');
	const isText = $derived(bet.answer_type === 'text');
	// One switch for the wording: text Bets take answers, choice Bets take picks.
	const noun = $derived(isText ? 'answer' : 'pick');
	const error = $derived(isText || choiceDraft === null ? form?.error : choiceError);
	// What the User saved, as it reads on screen: an option's label or their own text.
	const picked = $derived(
		isText ? (pick?.answer_text ?? undefined) : bet.options.find((option) => option.id === pick?.outcome_id)?.label
	);
	// After a failed submission, keep what was typed rather than the saved answer.
	const typed = $derived(form?.error ? (form.answerText ?? '') : (pick?.answer_text ?? ''));

	function saveChoice(event: Event) {
		const input = event.currentTarget as HTMLInputElement | HTMLSelectElement;
		choiceDraft = input.value;
		if (!submitting && !withdrawing) input.form?.requestSubmit();
	}

	const submitPick: SubmitFunction = ({ cancel, formData, formElement }) => {
		if (submitting || withdrawing) {
			cancel();
			return;
		}
		const outcome = isText ? null : String(formData.get('outcome_id') ?? '');
		if (outcome !== null) {
			choiceDraft = outcome;
			choiceError = null;
		}
		submitting = true;

		return async ({ update, result }) => {
			try {
				// The user may have navigated away before the write finished.
				if (!formElement.isConnected) return;
				if (outcome !== null && result.type === 'error') {
					choiceError = 'Could not save your pick. Try again.';
					await invalidateAll();
				} else {
					await update({ reset: false });
					if (result.type === 'failure') {
						if (outcome !== null) {
							choiceError = typeof result.data?.error === 'string' ? result.data.error : 'Could not save your pick. Try again.';
						}
						// Picking might have closed while this page was open.
						await invalidateAll();
					}
				}
			} finally {
				submitting = false;
			}

			if (outcome === null || status !== 'OPEN' || !formElement.isConnected) return;
			// A later selection waits for the current write, so an older request cannot overwrite it.
			if (choiceDraft !== outcome) {
				await tick();
				if (!submitting && formElement.isConnected && status === 'OPEN') formElement.requestSubmit();
			} else if (result.type === 'success') {
				choiceDraft = null;
			}
		};
	};

	const submitWithdraw: SubmitFunction = ({ cancel }) => {
		if (submitting || withdrawing) {
			cancel();
			return;
		}
		withdrawing = true;
		choiceDraft = null;
		choiceError = null;
		return async ({ update, result }) => {
			try {
				await update({ reset: false });
				// Picking might have locked while this page was open.
				if (result.type === 'failure') await invalidateAll();
			} finally {
				withdrawing = false;
			}
		};
	};
</script>

<article class="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
	<div class="flex flex-wrap items-start justify-between gap-3">
		<h3 dir="auto" class="text-lg font-bold tracking-tight text-[var(--text)]">{bet.statement}</h3>
		<div class="flex flex-wrap items-center gap-2">
			{#if awaitingResolution}
				<span
					class="inline-flex shrink-0 items-center rounded-full border border-[var(--warn-border)] bg-[var(--warn-soft)] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--warn)]"
				>
					Awaiting resolution
				</span>
			{/if}
			{#if ownTimes}
				<StatusBadge {status} />
			{/if}
		</div>
	</div>
	{#if ownTimes}
		<div class="mt-2 flex flex-wrap gap-x-5 gap-y-1">
			{#if locksBeforeClose}
				<p class="font-mono text-xs text-[var(--warn)]">Picks lock <LocalTime iso={bet.effective_lock_at} /></p>
			{/if}
			<p class="font-mono text-xs text-[var(--text-muted)]">Closes <LocalTime iso={bet.effective_deadline} /></p>
		</div>
	{/if}
	<EditBetControl {bet} />
	<BetPickingControl {bet} />
	{#if error}
		<p
			role="alert"
			class="mt-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger)]"
		>
			{error}
		</p>
	{/if}
	{#if isText && form?.saved}
		<p role="status" class="mt-4 text-sm font-semibold text-[var(--accent)]">Answer saved.</p>
	{:else if isText && form?.withdrawn}
		<p role="status" class="mt-4 text-sm font-semibold text-[var(--accent)]">Answer withdrawn.</p>
	{/if}

	{#if status === 'OPEN' && loggedIn && user && member}
		<form
			method="POST"
			action="?/pick"
			class="mt-4 space-y-4"
			use:enhance={submitPick}
		>
			<input type="hidden" name="bet_id" value={bet.id} />
			{#if isText}
				<label for={`answer-${bet.id}`} class={labelClass}>Your answer</label>
				<!-- No maxlength: browsers count UTF-16 units, the API counts code points (500). -->
				<input
					id={`answer-${bet.id}`}
					name="answer_text"
					required
					autocomplete="off"
					value={typed}
					class={inputClass}
					aria-describedby={`answer-hint-${bet.id}`}
				/>
				<p id={`answer-hint-${bet.id}`} class="mt-1 text-xs text-[var(--text-subtle)]">Up to 500 characters.</p>
			{:else if bet.presentation === 'dropdown'}
				<label for={`outcome-${bet.id}`} class={labelClass}>Your pick</label>
				<select id={`outcome-${bet.id}`} name="outcome_id" required class={inputClass} onchange={saveChoice}>
					<option value="" disabled selected={selected === ''}>Select an option</option>
					{#each bet.options as option (option.id)}
						<option value={option.id} selected={selected === option.id}>{option.label}</option>
					{/each}
				</select>
			{:else}
				<fieldset>
					<legend class={labelClass}>Your pick</legend>
					<div class="mt-2.5 grid gap-2">
						{#each bet.options as option (option.id)}
							<label
								class="flex cursor-pointer items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2.5 text-sm text-[var(--text)] transition hover:border-[var(--border-strong)] has-[:checked]:border-[var(--accent)] has-[:checked]:bg-[var(--accent-soft)]"
							>
								<input
									type="radio"
									name="outcome_id"
									value={option.id}
									required
									checked={selected === option.id}
									onchange={saveChoice}
									class={choiceInputClass}
								/>
								<span>{option.label}</span>
								{#if pick?.outcome_id === option.id}
									<span class="ml-auto font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
										Your pick
									</span>
								{/if}
							</label>
						{/each}
					</div>
				</fieldset>
			{/if}
			{#if isText}
				<div class="flex flex-wrap items-center gap-4 border-t border-[var(--border)] pt-4">
					<button type="submit" disabled={submitting} class={submitClass}>
						{submitting ? 'Saving…' : pick ? 'Change answer' : 'Save answer'}
					</button>
					{#if picked}
						<span class="min-w-0 text-xs text-[var(--text-muted)] wrap-anywhere">Saved: {picked}</span>
					{/if}
				</div>
			{:else}
				<div class="flex min-h-5 flex-wrap items-center gap-2">
					<p role="status" class="min-w-0 text-xs text-[var(--text-muted)] wrap-anywhere">
						{#if submitting}
							Saving pick…
						{:else if picked}
							Saved: {picked}
						{:else if form?.withdrawn}
							Pick withdrawn.
						{/if}
					</p>
					{#if error && selected && !submitting}
						<button type="submit" class={secondaryButtonClass}>Retry pick</button>
					{/if}
				</div>
				<noscript><button type="submit" class={submitClass}>Save pick</button></noscript>
			{/if}
		</form>
		{#if pick}
			<form method="POST" action="?/withdrawPick" class="mt-3" use:enhance={submitWithdraw}>
				<input type="hidden" name="bet_id" value={bet.id} />
				<button
					type="submit"
					disabled={submitting || withdrawing}
					class="rounded-lg border border-[var(--danger-border)] px-3 py-2 text-sm font-semibold text-[var(--danger)] hover:underline disabled:opacity-50"
				>
					{withdrawing ? 'Withdrawing…' : 'Withdraw'}
				</button>
			</form>
		{/if}
	{:else}
		{#if !isText && !bet.resolution}
			<ul class="mt-4 grid gap-2 sm:grid-cols-2">
				{#each bet.options as option (option.id)}
					<li class="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2.5 text-sm text-[var(--text)]">
						{option.label}
					</li>
				{/each}
			</ul>
		{/if}
		{#if status === 'LOCKED'}
			<p class="mt-4 text-sm font-semibold text-[var(--warn)]">Picks are locked.</p>
		{:else if status === 'CLOSED'}
			<p class="mt-4 text-sm font-semibold text-[var(--text)]">
				{isText ? 'Answers' : 'Picks'} are closed.{isCreator ? '' : ' Result pending.'}
			</p>
		{/if}
		{#if !loggedIn}
			<p class="mt-3 text-sm text-[var(--text-muted)]">
				{status === 'OPEN' ? `Log in to save your ${noun}.` : `Log in to see your saved ${noun}.`}
			</p>
			<a href={loginHref} class="mt-2 inline-block text-sm font-semibold text-[var(--accent)] hover:underline">
				Log in
			</a>
		{:else if !user}
			<p class="mt-3 text-sm text-[var(--text-muted)]">This account has no User profile yet.</p>
			<a href="/no-user" class="mt-2 inline-block text-sm font-semibold text-[var(--accent)] hover:underline">
				What now?
			</a>
		{:else if picked}
			{#if !bet.resolution || poolStatus === 'OPEN' || poolStatus === 'LOCKED'}
				<p class="mt-3 text-sm text-[var(--text-muted)] wrap-anywhere">
					Your {noun}: <strong class="text-[var(--text)]">{picked}</strong>
				</p>
			{/if}
			{#if pick?.results_at_reveal}
				<p class="mt-1.5 text-sm font-semibold text-[var(--accent)]" role="status">
					Resolved: results at the reveal
				</p>
			{/if}
		{:else if status === 'OPEN' && !member}
			<p class="mt-3 text-sm text-[var(--text-muted)]">Join this pool to save your {noun}.</p>
		{:else}
			<p class="mt-3 text-sm text-[var(--text-muted)]">
				{isText ? 'You did not answer.' : 'You did not pick an option.'}
			</p>
		{/if}
	{/if}
	<BetPicks {bet} />
	<ResolveControl {bet} />
	<DeleteBetControl {bet} />
</article>
