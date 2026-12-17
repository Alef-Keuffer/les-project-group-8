<script lang="ts">
	import { enhance } from '$app/forms';
	import { tick } from 'svelte';
	import { enhanceReloadOnFailure } from '#lib/components/enhance.ts';
	import { labelClass, secondaryButtonClass, submitClass } from '#lib/form.ts';
	import type { PoolFormState } from '#lib/pool.ts';
	import type { PickVisibility, PoolStatus } from '#lib/types.ts';
	import DeadlineInput from './DeadlineInput.svelte';
	import LocalTime from './LocalTime.svelte';
	import LockAtInput from './LockAtInput.svelte';
	import PickVisibilityInput from './PickVisibilityInput.svelte';
	import PoolDescriptionInput from './PoolDescriptionInput.svelte';
	import PoolListedInput from './PoolListedInput.svelte';
	import PoolNameInput from './PoolNameInput.svelte';

	type ManageForm = PoolFormState & {
		action?: string;
		saved?: boolean;
	};

	// The Creator can edit pool details and Pick visibility after the deadline, when timing becomes read-only (ADR 0009).
	let {
		name,
		description,
		listed,
		deadline,
		lockAt = null,
		pickVisibility = 'at_pool_deadline',
		revealAt = null,
		status,
		canDelete = false,
		awaitingResolutionCount = 0,
		hasUnrevealedClosedBets = false,
		form = null
	}: {
		name: string;
		description: string;
		listed: boolean;
		deadline: string;
		lockAt?: string | null;
		pickVisibility?: PickVisibility;
		revealAt?: string | null;
		status: PoolStatus;
		canDelete?: boolean;
		/** Closed, unresolved Bets waiting for the Creator's Resolution (US54). */
		awaitingResolutionCount?: number;
		/** Closed Bets whose Picks and result still wait for their reveal (US48). */
		hasUnrevealedClosedBets?: boolean;
		form?: ManageForm | null;
	} = $props();

	let editing = $state<boolean | null>(null);
	let deadlineDraft = $state('');
	let dismissedEdit = $state.raw<ManageForm | null>(null);
	let editButton = $state<HTMLButtonElement>();
	let confirming = $state<'close' | 'lock' | 'reveal' | null>(null);
	let lockButton = $state<HTMLButtonElement>();
	let closeButton = $state<HTMLButtonElement>();
	let revealButton = $state<HTMLButtonElement>();
	let submitting = $state(false);
	let confirmingDelete = $state(false);
	let deleting = $state(false);
	let deleteButton = $state<HTMLButtonElement>();
	let cancelDeleteButton = $state<HTMLButtonElement>();
	const isBeforeDeadline = $derived(status === 'OPEN' || status === 'LOCKED');
	const edit = $derived(form?.action === 'updatePool' && form !== dismissedEdit ? form : null);
	const isEditing = $derived(editing ?? Boolean(edit?.error));
	const activeForm = $derived(form === dismissedEdit ? null : form);
	const pickingActionClass = `${secondaryButtonClass} aria-expanded:border-[var(--accent-border)] aria-expanded:bg-[var(--accent-soft)]`;
	const pickingStatusClass = 'inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2 text-xs font-semibold text-[var(--text-muted)]';

	// A refusal reloads the Pool, so one locked or closed in the meantime reflects its live state.
	const submit = (done: () => void) => enhanceReloadOnFailure((value) => (submitting = value), done);
	const submitDelete = enhanceReloadOnFailure((value) => (deleting = value));

	async function cancelEdit() {
		dismissedEdit = edit;
		editing = false;
		await tick();
		editButton?.focus();
	}

	async function cancelPicking() {
		const trigger =
			confirming === 'lock' ? lockButton : confirming === 'reveal' ? revealButton : closeButton;
		confirming = null;
		await tick();
		trigger?.focus();
	}

	function dismissPickingOnFocusOut(event: FocusEvent) {
		const next = event.relatedTarget;
		if (confirming && !submitting && (!(next instanceof Node) || !(event.currentTarget as HTMLElement).contains(next))) {
			confirming = null;
		}
	}

	function dismissPickingOnEscape(event: KeyboardEvent) {
		if (event.key === 'Escape' && confirming && !submitting) {
			event.preventDefault();
			void cancelPicking();
		}
	}

	async function toggleDeleteConfirmation(open: boolean) {
		confirmingDelete = open;
		await tick();
		(open ? cancelDeleteButton : deleteButton)?.focus();
	}
</script>

<svelte:window onkeydown={dismissPickingOnEscape} />

<section class="mt-6 space-y-4" aria-label="Manage pool">
	{#if awaitingResolutionCount > 0}
		<p
			class="inline-flex items-center rounded-full border border-[var(--warn-border)] bg-[var(--warn-soft)] px-3 py-1 font-mono text-xs font-semibold text-[var(--warn)]"
		>
			{awaitingResolutionCount} {awaitingResolutionCount === 1 ? 'bet awaits' : 'bets await'} resolution
		</p>
	{/if}
	{#if activeForm?.error}
		<p
			role="alert"
			class="mb-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger)]"
		>
			{activeForm.error}
		</p>
	{/if}
	{#if edit?.saved && !isEditing}
		<p role="status" class="mb-4 text-sm font-semibold text-[var(--accent)]">Changes saved.</p>
	{/if}

	<div class="grid items-start gap-4 sm:grid-cols-2">
		<section
			class="relative rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6"
			aria-labelledby="picking-heading"
			onfocusout={dismissPickingOnFocusOut}
		>
			<h2 id="picking-heading" class="text-base font-bold text-[var(--text)]">Picking</h2>
			{#if lockAt && isBeforeDeadline}
				<p class="mt-2 text-sm text-[var(--text-muted)]">Picks lock <LocalTime iso={lockAt} /></p>
			{/if}
			<div class="mt-4 flex flex-wrap gap-2">
				{#if status === 'OPEN'}
					<button
						type="button"
						class={pickingActionClass}
						bind:this={lockButton}
						aria-expanded={confirming === 'lock'}
						aria-controls={confirming === 'lock' ? 'confirm-lock-picks' : undefined}
						disabled={submitting}
						onclick={() => (confirming = confirming === 'lock' ? null : 'lock')}>Lock picks now</button
					>
				{:else if status === 'LOCKED'}
					<span class={pickingStatusClass}>Picks locked</span>
				{/if}
				{#if isBeforeDeadline}
					<button
						type="button"
						class={pickingActionClass}
						bind:this={closeButton}
						aria-expanded={confirming === 'close'}
						aria-controls={confirming === 'close' ? 'confirm-close-picking' : undefined}
						disabled={submitting}
						onclick={() => (confirming = confirming === 'close' ? null : 'close')}>Close picking now</button
					>
				{:else}
					<span class={pickingStatusClass}>Picking closed</span>
				{/if}
				{#if hasUnrevealedClosedBets}
					<button
						type="button"
						class={pickingActionClass}
						bind:this={revealButton}
						aria-expanded={confirming === 'reveal'}
						aria-controls={confirming === 'reveal' ? 'confirm-reveal-now' : undefined}
						disabled={submitting}
						onclick={() => (confirming = confirming === 'reveal' ? null : 'reveal')}>Reveal now</button
					>
				{/if}
			</div>
			{#if status === 'OPEN' && confirming === 'lock'}
				<form
					id="confirm-lock-picks"
					method="POST"
					action="?/lockPicks"
					use:enhance={submit(() => (confirming = null))}
					class="absolute inset-x-0 top-full z-10 mt-2 space-y-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-4 text-sm shadow-lg"
					aria-label="Lock picks now?"
				>
					<p class="text-[var(--text)]">
						Picks lock now. Picks reveal according to the pool's visibility setting. You can move or clear the lock time before the deadline to unlock picks.
					</p>
					<span class="flex gap-2">
						<button type="submit" disabled={submitting} class={secondaryButtonClass}>Confirm lock</button>
						<button type="button" class={secondaryButtonClass} disabled={submitting} onclick={cancelPicking}>Cancel</button>
					</span>
				</form>
			{/if}

			{#if isBeforeDeadline && confirming === 'close'}
				<form
					id="confirm-close-picking"
					method="POST"
					action="?/closePicking"
					use:enhance={submit(() => (confirming = null))}
					class="absolute inset-x-0 top-full z-10 mt-2 space-y-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-4 text-sm shadow-lg"
					aria-label="Close picking now?"
				>
					<p class="text-[var(--text)]">
						Picking closes now. A closed pool never reopens; picks reveal according to the pool's visibility setting.
					</p>
					<span class="flex gap-2">
						<button type="submit" disabled={submitting} class={secondaryButtonClass}>Confirm close</button>
						<button type="button" class={secondaryButtonClass} disabled={submitting} onclick={cancelPicking}>Cancel</button>
					</span>
				</form>
			{/if}

			{#if hasUnrevealedClosedBets && confirming === 'reveal'}
				<form
					id="confirm-reveal-now"
					method="POST"
					action="?/revealNow"
					use:enhance={submit(() => (confirming = null))}
					class="absolute inset-x-0 top-full z-10 mt-2 space-y-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-4 text-sm shadow-lg"
					aria-label="Reveal now?"
				>
					<p class="text-[var(--text)]">
						Every closed bet's picks and results become public now. Open bets still reveal at their deadline.
					</p>
					<span class="flex gap-2">
						<button type="submit" disabled={submitting} class={secondaryButtonClass}>Confirm reveal</button>
						<button type="button" class={secondaryButtonClass} disabled={submitting} onclick={cancelPicking}>Cancel</button>
					</span>
				</form>
			{/if}
		</section>
		<div class="space-y-4">
			<section class="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6" aria-labelledby="pool-details-heading">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<h2 id="pool-details-heading" class="text-base font-bold text-[var(--text)]">Pool details</h2>
					<button
						type="button"
						disabled={isEditing || submitting}
						class={secondaryButtonClass}
						bind:this={editButton}
						aria-expanded={isEditing}
						aria-controls={isEditing ? 'edit-pool' : undefined}
						onclick={() => (editing = true)}>Edit pool</button
					>
				</div>
				{#if isEditing}
					<div id="edit-pool" class="mt-5">
						<form method="POST" action="?/updatePool" aria-label="Edit pool details" use:enhance={submit(() => (editing = false))} class="space-y-5">
							<div>
								<PoolNameInput value={edit?.values?.name ?? name} error={edit?.fields?.name} />
							</div>

							<div>
								<PoolDescriptionInput
									value={edit?.values?.description ?? description}
									error={edit?.fields?.description}
								/>
							</div>

							<!-- One field per block: US46 and US48 add theirs here. A Closed Pool keeps its deadline read-only (ADR 0009). -->
							<div>
								{#if isBeforeDeadline}
									<DeadlineInput
										value={edit?.values?.deadline ?? deadline}
										error={edit?.fields?.deadline}
										onDeadlineChange={(local) => (deadlineDraft = local)}
									/>
								{:else}
									<p class={labelClass}>Deadline</p>
									<p class="mt-1.5 text-sm text-[var(--text)]"><LocalTime iso={deadline} /></p>
									<p class="mt-1 text-xs text-[var(--text-muted)]">A closed pool never reopens.</p>
								{/if}
							</div>

							<div>
								{#if isBeforeDeadline}
									<LockAtInput
										value={edit?.values?.lock_at !== undefined ? edit.values.lock_at : (lockAt ?? '')}
										error={edit?.fields?.lock_at}
									/>
								{:else if lockAt}
									<p class={labelClass}>Pick lock</p>
									<p class="mt-1.5 text-sm text-[var(--text)]"><LocalTime iso={lockAt} /></p>
								{/if}
							</div>

							<PickVisibilityInput
								value={edit?.values?.pick_visibility ?? pickVisibility}
								revealAt={edit?.values?.reveal_at ?? revealAt ?? ''}
								deadline={isBeforeDeadline ? deadlineDraft : deadline}
								error={edit?.fields?.pick_visibility}
								revealError={edit?.fields?.reveal_at}
							/>

							<PoolListedInput checked={edit?.values?.listed ?? listed} />

							<div class="flex flex-wrap gap-2">
								<button type="submit" disabled={submitting} class={submitClass}>
									{submitting ? 'Saving…' : 'Save changes'}
								</button>
								<button type="button" disabled={submitting} class={secondaryButtonClass} onclick={cancelEdit}>Cancel</button>
							</div>
						</form>
					</div>
				{/if}
			</section>
			{#if canDelete}
				<section class="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6" aria-labelledby="delete-pool-heading">
					<div class="flex flex-wrap items-center justify-between gap-3">
						<h2 id="delete-pool-heading" class="text-base font-bold text-[var(--text)]">Delete this pool</h2>
						<button
							type="button"
							bind:this={deleteButton}
							disabled={confirmingDelete}
							class="rounded-lg border border-[var(--danger-border)] px-3.5 py-2 text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-soft)]"
							onclick={() => toggleDeleteConfirmation(true)}>Delete pool</button
						>
					</div>
					{#if confirmingDelete}
						<form
							method="POST"
							action="?/deletePool"
							use:enhance={submitDelete}
							class="mt-4 space-y-3 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] p-3 text-sm"
							aria-label="Confirm pool deletion"
						>
							<p class="text-[var(--text)]">This will permanently delete the pool and all its bets, outcomes, and picks.</p>
							<div class="flex flex-wrap gap-2">
								<button
									type="submit"
									disabled={deleting}
									class="rounded-lg border border-[var(--danger-border)] px-3.5 py-2 text-xs font-semibold text-[var(--danger)] hover:underline disabled:opacity-50"
								>
									{deleting ? 'Deleting…' : 'Confirm deletion'}
								</button>
								<button
									type="button"
									bind:this={cancelDeleteButton}
									disabled={deleting}
									class={secondaryButtonClass}
									onclick={() => toggleDeleteConfirmation(false)}>Cancel</button
								>
							</div>
						</form>
					{/if}
				</section>
			{/if}
		</div>
	</div>
</section>
