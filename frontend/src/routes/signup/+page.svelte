<script lang="ts">
	import { CHECK_INBOX_MESSAGE, NAME_MAX, PASSWORD_MIN } from '#lib/account.ts';
	import Form from '#lib/components/Form.svelte';
	import PasswordInput from '#lib/components/PasswordInput.svelte';
	import ResendEmail from '#lib/components/ResendEmail.svelte';
	import { errorClass, inputClass, labelClass, submitClass } from '#lib/form.ts';
	import { pageTitle } from '#lib/site.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>{pageTitle('Sign up')}</title>
</svelte:head>

<div class="mx-auto max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
	<h1 class="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">Create an account</h1>
	<p class="mt-1.5 text-sm text-[var(--text-muted)]">
		Your name is how other people see you in pools. Already have an account?
		<a href="/login" class="font-semibold text-[var(--accent)] hover:underline">Log in</a>
	</p>

	{#if form?.checkInbox}
		<p
			role="status"
			class="mt-7 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2.5 text-sm font-semibold text-[var(--text)]"
		>
			{CHECK_INBOX_MESSAGE}
		</p>
		<ResendEmail email={form.values.email} resent={form.resent} />
	{:else}
		<Form action="?/signUp" error={form?.error} class="mt-7 space-y-5">
			{#snippet children(submitting)}
				<div>
					<label for="email" class={labelClass}>Email</label>
					<input
						id="email"
						name="email"
						type="email"
						autocomplete="email"
						required
						value={form?.values?.email ?? ''}
						class={inputClass}
						aria-invalid={form?.fields?.email ? 'true' : undefined}
					/>
					{#if form?.fields?.email}<p class={errorClass}>{form.fields.email}</p>{/if}
				</div>

				<div>
					<label for="password" class={labelClass}>Password</label>
					<PasswordInput
						id="password"
						name="password"
						autocomplete="new-password"
						minlength={PASSWORD_MIN}
						ariaInvalid={form?.fields?.password ? 'true' : undefined}
					/>
					{#if form?.fields?.password}<p class={errorClass}>{form.fields.password}</p>{/if}
				</div>

				<div>
					<label for="name" class={labelClass}>Name</label>
					<input
						id="name"
						name="name"
						autocomplete="nickname"
						required
						maxlength={NAME_MAX}
						value={form?.values?.name ?? ''}
						class={inputClass}
						aria-invalid={form?.fields?.name ? 'true' : undefined}
					/>
					{#if form?.fields?.name}<p class={errorClass}>{form.fields.name}</p>{/if}
				</div>

				<div class="flex items-center gap-4 border-t border-[var(--border)] pt-5">
					<button type="submit" disabled={submitting} class={submitClass}>
						{submitting ? 'Signing up…' : 'Sign up'}
					</button>
					<a href="/" class="text-sm text-[var(--text-muted)] transition hover:text-[var(--text)]">Cancel</a>
				</div>
			{/snippet}
		</Form>
	{/if}
</div>
