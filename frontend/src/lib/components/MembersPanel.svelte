<script lang="ts">
	import { enhance } from '$app/forms';
	import { choiceInputClass, secondaryButtonClass } from '#lib/form.ts';
	import { recordHref } from '#lib/record.ts';
	import type { UserSummary } from '#lib/types.ts';

	// The Pool's Members for every reader (US38); the Creator can Remove anyone but themselves,
	// keeping their Picks by default.
	let {
		members,
		creatorId,
		canManage = false,
		form = null
	}: {
		members: UserSummary[];
		creatorId: string;
		canManage?: boolean;
		form?: { action?: string; error?: string } | null;
	} = $props();

	let confirming: string | null = $state(null);
	let submitting = $state(false);
	const error = $derived(form?.action === 'remove' ? form.error : undefined);
	const submit = () => {
		submitting = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			await update();
			submitting = false;
			confirming = null;
		};
	};
</script>

<section aria-labelledby="members-heading">
	<h2 id="members-heading" class="text-xl font-bold tracking-tight text-[var(--text)]">Current members</h2>
	{#if error}
		<p
			role="alert"
			class="mt-3 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger)]"
		>
			{error}
		</p>
	{/if}
	<ul class="mt-3 divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
		{#each members as member (member.id)}
			<li class="px-4 py-3">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<span class="min-w-0 flex-1 basis-40 text-sm font-semibold text-[var(--text)] wrap-anywhere">
						<a href={recordHref(member.id)} class="hover:underline">{member.name}</a>{#if member.id === creatorId}{' '}<span class="font-normal text-[var(--text-muted)]">(creator)</span>{/if}
					</span>
					{#if canManage && member.id !== creatorId && confirming !== member.id}
						<button
							type="button"
							class={secondaryButtonClass}
							aria-label={`Remove ${member.name}`}
							onclick={() => (confirming = member.id)}>Remove</button
						>
					{/if}
				</div>
				{#if confirming === member.id}
					<form
						method="POST"
						action="?/remove"
						use:enhance={submit}
						class="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-sm"
						aria-label={`Remove ${member.name}?`}
					>
						<input type="hidden" name="user_id" value={member.id} />
						<label class="flex cursor-pointer items-center gap-1.5 text-[var(--text)]">
							<input type="radio" name="picks" value="keep" checked class={choiceInputClass} /> Keep their picks
						</label>
						<label class="flex cursor-pointer items-center gap-1.5 text-[var(--text)]">
							<input type="radio" name="picks" value="delete" class={choiceInputClass} /> Delete their picks
						</label>
						<span class="flex gap-2">
							<button type="submit" disabled={submitting} class={secondaryButtonClass}>Confirm remove</button>
							<button type="button" class={secondaryButtonClass} onclick={() => (confirming = null)}>Cancel</button>
						</span>
					</form>
				{/if}
			</li>
		{/each}
	</ul>
</section>
