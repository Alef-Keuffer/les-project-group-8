<script lang="ts">
	import { enhance } from '$app/forms';
	import { enhanceReloadOnFailure } from '#lib/components/enhance.ts';
	import { labelClass, secondaryButtonClass, submitClass } from '#lib/form.ts';
	import type { PoolFormState } from '#lib/pool.ts';
	import type { PoolStatus } from '#lib/types.ts';
	import DeadlineInput from './DeadlineInput.svelte';
	import LocalTime from './LocalTime.svelte';
	import LockAtInput from './LockAtInput.svelte';
	import PoolDescriptionInput from './PoolDescriptionInput.svelte';
	import PoolListedInput from './PoolListedInput.svelte';
	import PoolNameInput from './PoolNameInput.svelte';

	type ManageForm = PoolFormState & {
		action?: string;
		saved?: boolean;
	};

	// The Creator's controls (US45, US46, US49): Edit pool, folded until wanted, Lock picks now, and Close
	// picking now, each behind an inline confirm step. Name, description and Listed can change after the
	// deadline; a Closed Pool's deadline and lock time only show.
	let {
		name,
		description,
		listed,
		deadline,
		lockAt = null,
		status,
		awaitingResolutionCount = 0,
		form = null
	}: {
		name: string;
		description: string;
		listed: boolean;
		deadline: string;
		lockAt?: string | null;
		status: PoolStatus;
		/** Closed, unresolved Bets waiting for the Creator's Resolution (US54). */
		awaitingResolutionCount?: number;
		form?: ManageForm | null;
	} = $props();

	let editing = $state(false);
	let confirming = $state<'close' | 'lock' | null>(null);
	let submitting = $state(false);
	const isBeforeDeadline = $derived(status === 'OPEN' || status === 'LOCKED');
	const outcome = $derived(
		form?.action === 'updatePool' || form?.action === 'closePicking' || form?.action === 'lockPicks' ? form : null
	);
	const edit = $derived(form?.action === 'updatePool' ? form : null);

	// A refusal reloads the Pool, so one locked or closed in the meantime reflects its live state.
	const submit = (done: () => void) => enhanceReloadOnFailure((value) => (submitting = value), done);
</script>

<section class="mt-10 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6" aria-labelledby="manage-heading">
	<div class="mb-5 flex flex-wrap items-center justify-between gap-3">
		<h2 id="manage-heading" class="text-xl font-bold tracking-tight text-[var(--text)]">Manage pool</h2>
		{#if awaitingResolutionCount > 0}
			<p
				class="inline-flex items-center rounded-full border border-[var(--warn-border)] bg-[var(--warn-soft)] px-3 py-1 font-mono text-xs font-semibold text-[var(--warn)]"
			>
				{awaitingResolutionCount} {awaitingResolutionCount === 1 ? 'bet awaits' : 'bets await'} resolution
			</p>
		{/if}
	</div>
	{#if outcome?.error}
		<p
			role="alert"
			class="mb-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger)]"
		>
			{outcome.error}
		</p>
	{/if}
	{#if edit?.saved && !editing}
		<p role="status" class="mb-4 text-sm font-semibold text-[var(--accent)]">Changes saved.</p>
	{/if}

	<div class="flex flex-wrap gap-3">
		<button
			type="button"
			class={secondaryButtonClass}
			aria-expanded={editing}
			aria-controls="edit-pool"
			onclick={() => (editing = !editing)}>Edit pool</button
		>
		{#if status === 'OPEN' && confirming !== 'lock'}
			<button type="button" class={secondaryButtonClass} onclick={() => (confirming = 'lock')}>Lock picks now</button>
		{/if}
		{#if isBeforeDeadline && confirming !== 'close'}
			<button type="button" class={secondaryButtonClass} onclick={() => (confirming = 'close')}>Close picking now</button>
		{/if}
	</div>

	{#if status === 'OPEN' && confirming === 'lock'}
		<form
			method="POST"
			action="?/lockPicks"
			use:enhance={submit(() => (confirming = null))}
			class="mt-4 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-sm"
			aria-label="Lock picks now?"
		>
			<p class="text-[var(--text)]">
				Picks lock now and stay hidden until the deadline. You can move or clear the lock time before the deadline to unlock picks.
			</p>
			<span class="flex gap-2">
				<button type="submit" disabled={submitting} class={secondaryButtonClass}>Confirm lock</button>
				<button type="button" class={secondaryButtonClass} onclick={() => (confirming = null)}>Cancel</button>
			</span>
		</form>
	{/if}

	{#if isBeforeDeadline && confirming === 'close'}
		<form
			method="POST"
			action="?/closePicking"
			use:enhance={submit(() => (confirming = null))}
			class="mt-4 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-sm"
			aria-label="Close picking now?"
		>
			<p class="text-[var(--text)]">Picking closes now and everyone's picks become public. A closed pool never reopens.</p>
			<span class="flex gap-2">
				<button type="submit" disabled={submitting} class={secondaryButtonClass}>Confirm close</button>
				<button type="button" class={secondaryButtonClass} onclick={() => (confirming = null)}>Cancel</button>
			</span>
		</form>
	{/if}

	{#if editing}
		<div id="edit-pool" class="mt-5">
			<form method="POST" action="?/updatePool" use:enhance={submit(() => (editing = false))} class="space-y-5">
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
						<DeadlineInput value={edit?.values?.deadline ?? deadline} error={edit?.fields?.deadline} />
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

				<PoolListedInput checked={edit?.values?.listed ?? listed} />

				<button type="submit" disabled={submitting} class={submitClass}>
					{submitting ? 'Saving…' : 'Save changes'}
				</button>
			</form>
		</div>
	{/if}
</section>
