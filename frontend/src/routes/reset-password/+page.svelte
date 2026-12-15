<script lang="ts">
	import { PASSWORD_MIN } from '#lib/account.ts';
	import Form from '#lib/components/Form.svelte';
	import PasswordInput from '#lib/components/PasswordInput.svelte';
	import { errorClass, labelClass, submitClass } from '#lib/form.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const linkClass = 'font-semibold text-[var(--accent)] hover:underline';
</script>

<svelte:head>
	<title>Choose a new password · LES</title>
</svelte:head>

<div class="mx-auto max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
	<h1 class="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">Choose a new password</h1>

	{#if data.canReset}
		<p class="mt-1.5 text-sm text-[var(--text-muted)]">
			Enter a new password for your account. Saving will log out your other sessions.
		</p>

		<Form error={form?.error} class="mt-7 space-y-5">
			{#snippet children(submitting)}
				<div>
					<label for="password" class={labelClass}>New password</label>
					<PasswordInput
						id="password"
						name="password"
						autocomplete="new-password"
						minlength={PASSWORD_MIN}
						ariaInvalid={form?.fields?.password ? 'true' : undefined}
					/>
					{#if form?.fields?.password}<p class={errorClass}>{form.fields.password}</p>{/if}
				</div>

				<div class="flex items-center gap-4 border-t border-[var(--border)] pt-5">
					<button type="submit" disabled={submitting} class={submitClass}>
						{submitting ? 'Saving…' : 'Save new password'}
					</button>
					<a href="/" class="text-sm text-[var(--text-muted)] transition hover:text-[var(--text)]">Cancel</a>
				</div>
			{/snippet}
		</Form>
	{:else}
		{#if form?.error}
			<p
				role="alert"
				class="mt-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
			>
				{form.error}
			</p>
		{/if}
		<p class="mt-1.5 text-sm text-[var(--text-muted)]">
			You can only choose a new password by opening a reset link from your email.
		</p>
		<div class="mt-6 flex items-center gap-4 border-t border-[var(--border)] pt-5 text-sm">
			{#if !data.loggedIn}
				<a href="/forgot-password" class={linkClass}>Request a reset link</a>
			{/if}
			<a href="/" class={linkClass}>Home</a>
		</div>
	{/if}
</div>
