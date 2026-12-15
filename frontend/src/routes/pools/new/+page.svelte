<script lang="ts">
	import PoolForm from '#lib/components/PoolForm.svelte';
	import { pageTitle } from '#lib/site.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>{pageTitle('New pool')}</title>
</svelte:head>

<div class="mx-auto max-w-2xl">
	<a
		href="/"
		class="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--text-muted)] transition hover:text-[var(--text)]"
	>
		← Back to pools
	</a>

	<div class="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
		<h1 class="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">New pool</h1>
		<p class="mt-1.5 text-sm text-[var(--text-muted)]">
			Create your pool with a shared deadline, then add its bets.
		</p>

		<div class="mt-7">
			<PoolForm {form} />
		</div>
	</div>
</div>
