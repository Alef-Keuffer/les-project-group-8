<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import BetPicks from '#lib/components/BetPicks.svelte';
	import CorrectPickers from '#lib/components/CorrectPickers.svelte';
	import DeleteBetControl from '#lib/components/DeleteBetControl.svelte';
	import EditBetControl from '#lib/components/EditBetControl.svelte';
	import ResolveControl from '#lib/components/ResolveControl.svelte';
	import { choiceInputClass, inputClass, labelClass, submitClass } from '#lib/form.ts';
	import { getWinningOutcomeId } from '#lib/pool.ts';
	import type { Bet, BetStatus, Pick, PoolStatus, UserSummary } from '#lib/types.ts';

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
	let submitting = $state<'save' | 'withdraw' | null>(null);
	const pickFormId = $derived(`pick-form-${bet.id}`);
	const status = $derived<BetStatus>(bet.resolution ? 'RESOLVED' : poolStatus);
	const awaitingResolution = $derived(isCreator && poolStatus !== 'OPEN' && !bet.resolution);
	const winningOutcomeId = $derived(getWinningOutcomeId(bet));
	const selected = $derived(form?.outcomeId ?? pick?.outcome_id ?? '');
	const isText = $derived(bet.answer_type === 'text');
	// One switch for the wording: text Bets take answers, choice Bets take picks.
	const noun = $derived(isText ? 'answer' : 'pick');
	const Noun = $derived(isText ? 'Answer' : 'Pick');
	// What the User saved, as it reads on screen: an option's label or their own text.
	const picked = $derived(
		isText ? (pick?.answer_text ?? undefined) : bet.options.find((option) => option.id === pick?.outcome_id)?.label
	);
	// After a failed submission, keep what was typed rather than the saved answer.
	const typed = $derived(form?.answerText ?? pick?.answer_text ?? '');

	function submit(action: 'save' | 'withdraw'): SubmitFunction {
		return ({ cancel }) => {
			if (submitting) {
				cancel();
				return;
			}
			submitting = action;
			return async ({ update, result }) => {
				try {
					// Keep the inputs when the saved value did not change.
					await update({ reset: false });
					// Reload eligibility and the saved Pick after a stale submission.
					if (result.type === 'failure') await invalidateAll();
				} finally {
					submitting = null;
				}
			};
		};
	}
</script>

<article class="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
	<div class="flex flex-wrap items-start justify-between gap-3">
		<h3 dir="auto" class="text-lg font-bold tracking-tight text-[var(--text)]">{bet.statement}</h3>
		{#if awaitingResolution}
			<span
				class="inline-flex shrink-0 items-center rounded-full border border-[var(--warn-border)] bg-[var(--warn-soft)] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--warn)]"
			>
				Awaiting resolution
			</span>
		{/if}
	</div>
	<EditBetControl {bet} {poolStatus} />
	{#if form?.error}
		<p
			role="alert"
			class="mt-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger)]"
		>
			{form.error}
		</p>
	{/if}
	{#if form?.saved}
		<p role="status" class="mt-4 text-sm font-semibold text-[var(--accent)]">{Noun} saved.</p>
	{:else if form?.withdrawn}
		<p role="status" class="mt-4 text-sm font-semibold text-[var(--accent)]">{Noun} withdrawn.</p>
	{/if}

	{#if status === 'OPEN' && loggedIn && user && member}
		<!-- A change to the saved Pick identity discards any draft in the browser controls. -->
		{#key pick?.id}
			<form id={pickFormId} method="POST" action="?/pick" class="mt-4 space-y-4" use:enhance={submit('save')}>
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
					<select id={`outcome-${bet.id}`} name="outcome_id" required class={inputClass}>
						<option value="">Select an option</option>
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
			</form>
		{/key}
		<div class="mt-4 flex flex-wrap items-center gap-4 border-t border-[var(--border)] pt-4">
			<button type="submit" form={pickFormId} disabled={submitting !== null} class={submitClass}>
				{submitting === 'save' ? 'Saving…' : `${pick ? 'Change' : 'Save'} ${noun}`}
			</button>
			{#if picked}
				<span class="min-w-0 text-xs text-[var(--text-muted)] wrap-anywhere">Saved: {picked}</span>
			{/if}
			{#if pick?.user_id === user.id}
				<form method="POST" action="?/withdrawPick" use:enhance={submit('withdraw')}>
					<input type="hidden" name="bet_id" value={bet.id} />
					<button
						type="submit"
						disabled={submitting !== null}
						class="rounded-lg border border-[var(--danger-border)] px-3 py-2 text-sm font-semibold text-[var(--danger)] hover:underline disabled:opacity-50"
					>
						{submitting === 'withdraw' ? 'Withdrawing…' : 'Withdraw'}
					</button>
				</form>
			{/if}
		</div>
	{:else}
		{#if !isText}
			<ul class="mt-4 grid gap-2 sm:grid-cols-2">
				{#each bet.options as option (option.id)}
					<li
						class={[
							'rounded-xl border px-3.5 py-2.5 text-sm',
							winningOutcomeId === option.id
								? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text)]'
								: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)]'
						]}
					>
						{option.label}
						{#if winningOutcomeId === option.id}
							<strong class="ml-2 font-mono text-[11px] uppercase tracking-wider text-[var(--accent)]">Winner</strong>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
		{#if status === 'LOCKED'}
			<p class="mt-4 text-sm font-semibold text-[var(--warn)]">Picks are locked.</p>
		{:else if status !== 'OPEN'}
			<p class="mt-4 text-sm font-semibold text-[var(--text)]">{Noun}s are closed.</p>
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
			<p class="mt-3 text-sm text-[var(--text-muted)] wrap-anywhere">
				Your {noun}: <strong class="text-[var(--text)]">{picked}</strong>
			</p>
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
	<CorrectPickers {bet} />
	<DeleteBetControl {bet} />
</article>
