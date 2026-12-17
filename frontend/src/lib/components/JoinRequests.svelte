<script lang="ts">
	import { enhance } from '$app/forms';
	import { enhanceReloadOnFailure } from '#lib/components/enhance.ts';
	import { secondaryButtonClass } from '#lib/form.ts';
	import LocalTime from './LocalTime.svelte';
	import type { JoinRequest, PoolStatus } from '#lib/types.ts';

	// The Join requests panel the Creator sees on the Members page (US35, US49): Approve or Approve all before the lock, Reject at any time.
	let {
		requests,
		poolStatus,
		form = null
	}: {
		requests: JoinRequest[];
		poolStatus: PoolStatus;
		form?: { action?: string; error?: string } | null;
	} = $props();

	let submitting = $state(false);
	const locked = $derived(poolStatus !== 'OPEN');
	const error = $derived(form && ['approve', 'approveAll', 'reject'].includes(form.action ?? '') ? form.error : undefined);
	const approveClass =
		'cursor-pointer rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50';
	const submit = enhanceReloadOnFailure((value) => {
		submitting = value;
	});
</script>

<section aria-labelledby="join-requests-heading">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h2 id="join-requests-heading" class="text-xl font-bold tracking-tight text-[var(--text)]">Join requests</h2>
		{#if requests.length > 0}
			<form method="POST" action="?/approveAll" use:enhance={submit}>
				<button type="submit" disabled={submitting || locked} class={approveClass}>Approve all</button>
			</form>
		{/if}
	</div>
	{#if error}
		<p
			role="alert"
			class="mt-3 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger)]"
		>
			{error}
		</p>
	{/if}
	{#if requests.length === 0}
		<p class="mt-3 text-sm text-[var(--text-muted)]">No pending requests.</p>
	{:else}
		{#if locked}
			<p class="mt-3 text-sm text-[var(--text-muted)]">
				{poolStatus === 'LOCKED'
					? 'Picks are locked, so requests can no longer be approved.'
					: 'The deadline has passed, so requests can no longer be approved.'}
			</p>
		{/if}
		<ul class="mt-3 divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
			{#each requests as request (request.user.id)}
				<li class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
					<!-- A name with no spaces wraps anywhere, so Approve and Reject stay on screen. -->
					<span class="min-w-0 flex-1 basis-40 text-sm text-[var(--text)] wrap-anywhere">
						<strong>{request.user.name}</strong>
						<span class="ml-2 font-mono text-[10px] uppercase tracking-wider text-[var(--text-subtle)]">
							Asked <LocalTime iso={request.created_at} />
						</span>
					</span>
					<span class="flex shrink-0 gap-2">
						<form method="POST" action="?/approve" use:enhance={submit}>
							<input type="hidden" name="user_id" value={request.user.id} />
							<button
								type="submit"
								disabled={submitting || locked}
								class={approveClass}
								aria-label={`Approve ${request.user.name}`}>Approve</button
							>
						</form>
						<form method="POST" action="?/reject" use:enhance={submit}>
							<input type="hidden" name="user_id" value={request.user.id} />
							<button
								type="submit"
								disabled={submitting}
								class={secondaryButtonClass}
								aria-label={`Reject ${request.user.name}`}>Reject</button
							>
						</form>
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>
