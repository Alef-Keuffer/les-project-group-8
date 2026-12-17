<script lang="ts">
	import { enhance } from '$app/forms';
	import { enhanceReloadOnFailure } from '#lib/components/enhance.ts';
	import { secondaryButtonClass } from '#lib/form.ts';
	import type { PoolView, UserSummary } from '#lib/types.ts';

	// The viewer's place in the Pool and what they can do about it (US35, ADR 0011).
	let {
		pool,
		loggedIn = false,
		user,
		loginHref,
		form = null
	}: {
		pool: PoolView;
		loggedIn?: boolean;
		user: UserSummary | null;
		loginHref: string;
		form?: { action?: string; error?: string } | null;
	} = $props();

	let submitting = $state(false);
	const isCreator = $derived(user?.id === pool.creator.id);
	const error = $derived(
		form && ['join', 'cancelRequest', 'leave'].includes(form.action ?? '') ? form.error : undefined
	);
	const accentButtonClass =
		'inline-flex cursor-pointer items-center justify-center rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50';
	const submit = enhanceReloadOnFailure((value) => {
		submitting = value;
	});
</script>

{#if !isCreator}
	<section class="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5" aria-label="Membership">
		{#if error}
			<p
				role="alert"
				class="mb-3 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger)]"
			>
				{error}
			</p>
		{/if}
		{#if pool.membership === 'member'}
			<div class="flex flex-wrap items-center justify-between gap-3">
				<p class="text-sm text-[var(--text)]">You are a member of this pool.</p>
				<form method="POST" action="?/leave" use:enhance={submit}>
					<button type="submit" disabled={submitting} class={secondaryButtonClass}>Leave pool</button>
				</form>
			</div>
			<p class="mt-2 text-xs text-[var(--text-muted)]">If you leave, your picks stay and still count.</p>
		{:else if pool.membership === 'requested'}
			<div class="flex flex-wrap items-center justify-between gap-3">
				<p role="status" class="text-sm font-semibold text-[var(--warn)]">Your request to join is pending.</p>
				<form method="POST" action="?/cancelRequest" use:enhance={submit}>
					<button type="submit" disabled={submitting} class={secondaryButtonClass}>Cancel request</button>
				</form>
			</div>
			<p class="mt-2 text-xs text-[var(--text-muted)]">{pool.creator.name} approves or rejects each request.</p>
		{:else if pool.status === 'OPEN'}
			<div class="flex flex-wrap items-center justify-between gap-3">
				<p class="text-sm text-[var(--text)]">Only members can make picks in this pool.</p>
				{#if user}
					<form method="POST" action="?/join" use:enhance={submit}>
						<button type="submit" disabled={submitting} class={accentButtonClass}>Request to join</button>
					</form>
				{:else if loggedIn}
					<a href="/no-user" class={secondaryButtonClass}>What now?</a>
				{:else}
					<a href={loginHref} class={accentButtonClass}>Request to join</a>
				{/if}
			</div>
			<p class="mt-2 text-xs text-[var(--text-muted)]">
				{#if user}
					{pool.creator.name} approves or rejects each request.
				{:else if loggedIn}
					This account has no User profile yet.
				{:else}
					Log in first, then ask to join.
				{/if}
			</p>
		{:else if pool.status === 'LOCKED'}
			<p class="text-sm text-[var(--text-muted)]">Picks are locked, so this pool takes no new members.</p>
		{:else}
			<p class="text-sm text-[var(--text-muted)]">The deadline has passed, so this pool takes no new members.</p>
		{/if}
	</section>
{/if}
