<script lang="ts">
	import { enhance } from '$app/forms';
	import { NAME_MAX } from '#lib/account.ts';
	import Form from '#lib/components/Form.svelte';
	import { choiceInputClass, inputClass, labelClass, secondaryButtonClass, submitClass } from '#lib/form.ts';
	import { pageTitle } from '#lib/site.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let savingSetting = $state(false);
	let confirmBeforeResolution = $derived(data.user?.confirm_before_resolution ?? true);
	const renameForm = $derived(form?.action === 'rename' ? form : null);
	const settingForm = $derived(form?.action === 'confirmBeforeResolution' ? form : null);
</script>

<svelte:head>
	<title>{pageTitle('Your account')}</title>
</svelte:head>

<div class="mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
	<h1 class="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">Your account</h1>
	<p class="mt-1.5 text-sm text-[var(--text-muted)]">
		Your name is how other people see you in pools. Changing it keeps your pools, picks and
		record.
	</p>

	<Form action="?/rename" error={renameForm?.error} class="mt-7 space-y-5">
		{#snippet children(submitting)}
			<div>
				<label for="name" class={labelClass}>Name</label>
				<input
					id="name"
					name="name"
					autocomplete="nickname"
					required
					maxlength={NAME_MAX}
					value={renameForm?.values?.name ?? data.user?.name ?? ''}
					class={inputClass}
				/>
			</div>

			<div class="flex items-center gap-4 border-t border-[var(--border)] pt-5">
				<button type="submit" disabled={submitting} class={submitClass}>
					{submitting ? 'Saving…' : 'Save name'}
				</button>
				<a href="/" class="text-sm text-[var(--text-muted)] transition hover:text-[var(--text)]">Cancel</a>
			</div>
		{/snippet}
	</Form>

	<form
		method="POST"
		action="?/confirmBeforeResolution"
		class="mt-6 border-t border-[var(--border)] pt-6"
		use:enhance={() => {
			savingSetting = true;
			return async ({ result, update }) => {
				try {
					await update({ reset: false });
					if (result.type !== 'success') {
						confirmBeforeResolution = data.user?.confirm_before_resolution ?? true;
					}
				} finally {
					savingSetting = false;
				}
			};
		}}
	>
		{#if settingForm?.error}
			<p
				role="alert"
				class="mb-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
			>
				{settingForm.error}
			</p>
		{/if}
		<div class="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-4">
			<input
				id="confirm-before-resolution"
				name="confirm_before_resolution"
				type="checkbox"
				bind:checked={confirmBeforeResolution}
				disabled={savingSetting}
				onchange={(event) => event.currentTarget.form?.requestSubmit()}
				aria-describedby="confirm-before-resolution-hint"
				class="mt-0.5 h-4 w-4 rounded {choiceInputClass}"
			/>
			<div>
				<label for="confirm-before-resolution" class="text-sm font-semibold text-[var(--text)]">
					Ask before resolving a Bet
				</label>
				<p id="confirm-before-resolution-hint" class="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
					Show a confirmation step before saving a Bet resolution so a misclick doesn't decide it.
				</p>
				{#if settingForm?.saved && !savingSetting}
					<p role="status" class="mt-1.5 text-xs font-semibold text-[var(--accent)]">Saved.</p>
				{/if}
			</div>
		</div>
		<noscript>
			<button type="submit" class="mt-3 {secondaryButtonClass}">Save setting</button>
		</noscript>
	</form>
</div>
