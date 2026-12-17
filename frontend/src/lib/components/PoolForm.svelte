<script lang="ts">
	import { submitClass } from '#lib/form.ts';
	import type { PoolFormState } from '#lib/pool.ts';
	import DeadlineInput from './DeadlineInput.svelte';
	import Form from './Form.svelte';
	import LockAtInput from './LockAtInput.svelte';
	import PickVisibilityInput from './PickVisibilityInput.svelte';
	import PoolDescriptionInput from './PoolDescriptionInput.svelte';
	import PoolListedInput from './PoolListedInput.svelte';
	import PoolNameInput from './PoolNameInput.svelte';

	let { form = null }: { form?: PoolFormState | null } = $props();
	let deadlineDraft = $state('');
</script>

<Form error={form?.error} class="space-y-5">
	{#snippet children(submitting)}
		<div>
			<PoolNameInput value={form?.values?.name} error={form?.fields?.name} />
		</div>

		<div>
			<PoolDescriptionInput value={form?.values?.description} error={form?.fields?.description} />
		</div>

		<div>
			<DeadlineInput
				value={form?.values?.deadline}
				error={form?.fields?.deadline}
				onDeadlineChange={(local) => (deadlineDraft = local)}
			/>
		</div>

		<div>
			<LockAtInput value={form?.values?.lock_at} error={form?.fields?.lock_at} />
		</div>

		<PickVisibilityInput
			value={form?.values?.pick_visibility ?? 'at_pool_deadline'}
			revealAt={form?.values?.reveal_at ?? ''}
			deadline={deadlineDraft}
			error={form?.fields?.pick_visibility}
			revealError={form?.fields?.reveal_at}
		/>

		<!-- Unticked by default: a new Pool is unlisted (US37, ADR 0011). -->
		<PoolListedInput checked={form?.values?.listed} />

		<div class="flex items-center gap-4 border-t border-[var(--border)] pt-5">
			<button type="submit" disabled={submitting} class={submitClass}>
				{submitting ? 'Creating…' : 'Create pool'}
			</button>
			<a href="/" class="text-sm text-[var(--text-muted)] transition hover:text-[var(--text)]">Cancel</a>
		</div>
	{/snippet}
</Form>
