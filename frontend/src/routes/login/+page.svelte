<script lang="ts">
	import { page } from '$app/state';
	import Form from '#lib/components/Form.svelte';
	import PasswordInput from '#lib/components/PasswordInput.svelte';
	import ResendEmail from '#lib/components/ResendEmail.svelte';
	import { inputClass, labelClass, submitClass } from '#lib/form.ts';
	import { pageTitle } from '#lib/site.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>{pageTitle('Log in')}</title>
</svelte:head>

<div class="mx-auto max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
	<h1 class="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">Log in</h1>
	<p class="mt-1.5 text-sm text-[var(--text-muted)]">
		No account yet? <a href="/signup" class="font-semibold text-[var(--accent)] hover:underline">Sign up</a>
	</p>

	<Form action="?/logIn" error={form?.error} class="mt-7 space-y-5">
		{#snippet children(submitting)}
			<input type="hidden" name="redirectTo" value={page.url.searchParams.get('redirectTo') ?? ''} />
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
				/>
			</div>

			<div>
				<label for="password" class={labelClass}>Password</label>
				<PasswordInput id="password" name="password" autocomplete="current-password" />
				<p class="mt-2 text-xs">
					<a href="/forgot-password" class="font-semibold text-[var(--accent)] hover:underline">Forgot password?</a>
				</p>
			</div>

			<div class="flex items-center gap-4 border-t border-[var(--border)] pt-5">
				<button type="submit" disabled={submitting} class={submitClass}>
					{submitting ? 'Logging in…' : 'Log in'}
				</button>
				<a href="/" class="text-sm text-[var(--text-muted)] transition hover:text-[var(--text)]">Cancel</a>
			</div>
		{/snippet}
	</Form>

	<!-- `in`: TypeScript folds the unconfirmed failure into the plain one, dropping its flag. -->
	{#if form && ('unconfirmed' in form || form.checkInbox)}
		<ResendEmail email={form.values.email} resent={form.resent} />
	{/if}
</div>
