<script lang="ts">
	import Form from '#lib/components/Form.svelte';
	import { inputClass, labelClass, submitClass } from '#lib/form.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>Forgot password · LES</title>
</svelte:head>

<div class="mx-auto max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
	<h1 class="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">Forgot password</h1>
	<p class="mt-1.5 text-sm text-[var(--text-muted)]">
		Enter your email address and we'll send you a link to choose a new password.
	</p>

	{#if form?.sent}
		<p
			role="status"
			class="mt-7 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2.5 text-sm font-semibold text-[var(--text)]"
		>
			{form.message}
		</p>
		<p class="mt-6 text-sm">
			<a href="/login" class="font-semibold text-[var(--accent)] hover:underline">Back to log in</a>
		</p>
	{:else}
		<Form error={form?.error} class="mt-7 space-y-5">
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
					/>
				</div>

				<div class="flex items-center gap-4 border-t border-[var(--border)] pt-5">
					<button type="submit" disabled={submitting} class={submitClass}>
						{submitting ? 'Sending…' : 'Send reset link'}
					</button>
					<a href="/login" class="text-sm text-[var(--text-muted)] transition hover:text-[var(--text)]">Back to log in</a>
				</div>
			{/snippet}
		</Form>
	{/if}
</div>
