<script lang="ts">
	import { enhance } from '$app/forms';
	import { secondaryButtonClass } from '#lib/form.ts';
	import { recordHref } from '#lib/record.ts';
	import type { FormerMember } from '#lib/types.ts';

	// Former Members whose Picks still count (US38): the Creator can delete them, at any time.
	let {
		formerMembers,
		form = null
	}: {
		formerMembers: FormerMember[];
		form?: { action?: string; error?: string } | null;
	} = $props();

	let confirming: string | null = $state(null);
	let submitting = $state(false);
	const error = $derived(form?.action === 'deletePicks' ? form.error : undefined);
	const count = (picks: number) => `${picks} pick${picks === 1 ? '' : 's'}`;
	const submit = () => {
		submitting = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			await update();
			submitting = false;
			confirming = null;
		};
	};
</script>

<section aria-labelledby="former-members-heading">
	<h2 id="former-members-heading" class="text-xl font-bold tracking-tight text-[var(--text)]">
		Former Members with Picks
	</h2>
	{#if error}
		<p
			role="alert"
			class="mt-3 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger)]"
		>
			{error}
		</p>
	{/if}
	{#if formerMembers.length === 0}
		<p class="mt-3 text-sm text-[var(--text-muted)]">No former members have picks here.</p>
	{:else}
		<ul class="mt-3 divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
			{#each formerMembers as former (former.user.id)}
				<li class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
					<span class="min-w-0 flex-1 basis-40 text-sm text-[var(--text)] wrap-anywhere">
						<strong><a href={recordHref(former.user.id)} class="hover:underline">{former.user.name}</a></strong>
						<span class="ml-2 font-mono text-[10px] uppercase tracking-wider text-[var(--text-subtle)]">
							{count(former.picks)}
						</span>
					</span>
					{#if confirming === former.user.id}
						<form method="POST" action="?/deletePicks" use:enhance={submit} class="flex flex-wrap items-center gap-2 text-sm text-[var(--text)]">
							<input type="hidden" name="user_id" value={former.user.id} />
							<span>Delete {count(former.picks)}? This can't be undone.</span>
							<button type="submit" disabled={submitting} class={secondaryButtonClass}>Yes, delete</button>
							<button type="button" class={secondaryButtonClass} onclick={() => (confirming = null)}>Cancel</button>
						</form>
					{:else}
						<button
							type="button"
							class={secondaryButtonClass}
							aria-label={`Delete ${former.user.name}'s picks`}
							onclick={() => (confirming = former.user.id)}>Delete picks</button
						>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>
