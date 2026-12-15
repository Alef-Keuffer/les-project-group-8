<script lang="ts">
	import Form from '#lib/components/Form.svelte';
	import { submitClass } from '#lib/form.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const expired = $derived(!data.valid || Boolean(form?.expired));
	const retry = $derived(form?.retry ?? data.retry);
</script>

<svelte:head>
	<title>{!expired && data.valid ? data.title : 'Link expired'} · LES</title>
</svelte:head>

<div class="mx-auto max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
	{#if !expired && data.valid}
		<h1 class="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">{data.heading}</h1>
		<p class="mt-1.5 text-sm text-[var(--text-muted)]">{data.description}</p>

		<Form class="mt-7 space-y-5">
			{#snippet children(submitting)}
				<input type="hidden" name="token_hash" value={data.tokenHash} />
				<input type="hidden" name="type" value={data.type} />
				<div class="border-t border-[var(--border)] pt-5">
					<button type="submit" disabled={submitting} class={submitClass}>
						{submitting ? data.submittingLabel : data.submitLabel}
					</button>
				</div>
			{/snippet}
		</Form>
	{:else}
		<h1 class="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
			This link has expired or was already used
		</h1>
		<p class="mt-1.5 text-sm text-[var(--text-muted)]">Links in our emails work once, for an hour.</p>
		<p class="mt-6 border-t border-[var(--border)] pt-5 text-sm">
			<a href={retry.href} class="font-semibold text-[var(--accent)] hover:underline">{retry.label}</a>
		</p>
	{/if}
</div>
