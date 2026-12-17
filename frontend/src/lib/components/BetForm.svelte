<script lang="ts">
	import BetAnswerTypeInput from '#lib/components/BetAnswerTypeInput.svelte';
	import BetOptionsInput, { type OptionRow } from '#lib/components/BetOptionsInput.svelte';
	import BetPresentationInput from '#lib/components/BetPresentationInput.svelte';
	import BetStatementInput from '#lib/components/BetStatementInput.svelte';
	import BetTimesInput from '#lib/components/BetTimesInput.svelte';
	import Form from '#lib/components/Form.svelte';
	import { submitClass } from '#lib/form.ts';
	import type { AnswerType, BetPresentation } from '#lib/types.ts';

	export type BetFormState = {
		error?: string;
		added?: boolean;
		saved?: boolean;
		fields?: {
			statement?: string;
			answer_type?: string;
			options?: string;
			presentation?: string;
			lock_at?: string;
			deadline?: string;
		};
		values?: {
			statement: string;
			answer_type?: string;
			options: string[];
			presentation: string;
			lock_at?: string;
			deadline?: string;
		};
	};

	let { form = null }: { form?: BetFormState | null } = $props();

	let nextKey = 0;

	// A failed free-text submission posts no options, so it also starts from two empty rows.
	function rowsFrom(labels?: string[]): OptionRow[] {
		return (labels?.length ? labels : ['', '']).map((value) => ({ key: nextKey++, value }));
	}

	// Initial values also render without JavaScript; the effect handles later submissions.
	// svelte-ignore state_referenced_locally
	let optionRows = $state<OptionRow[]>(rowsFrom(form?.values?.options));
	// svelte-ignore state_referenced_locally
	let answerType = $state<AnswerType>(form?.values?.answer_type === 'text' ? 'text' : 'choice');
	// svelte-ignore state_referenced_locally
	let presentation = $state<BetPresentation>(form?.values?.presentation === 'dropdown' ? 'dropdown' : 'radio');

	// Restore failed submissions; a successful addition starts a fresh Bet.
	$effect(() => {
		optionRows = rowsFrom(form?.values?.options);
		answerType = form?.values?.answer_type === 'text' ? 'text' : 'choice';
		presentation = form?.values?.presentation === 'dropdown' ? 'dropdown' : 'radio';
	});
</script>

<Form action="?/addBet" error={form?.error} class="space-y-5">
	{#snippet children(submitting)}
		<BetStatementInput value={form?.values?.statement ?? ''} error={form?.fields?.statement} />

		<BetAnswerTypeInput bind:value={answerType} error={form?.fields?.answer_type} />

		{#if answerType === 'text'}
			<p class="border-t border-[var(--border)] pt-5 text-sm text-[var(--text-muted)]">
				Participants type their own answer, up to 500 characters. Free-text bets cannot be resolved yet.
			</p>
		{:else}
			<BetOptionsInput
				bind:rows={optionRows}
				error={form?.fields?.options}
				onAdd={() => optionRows.push({ key: nextKey++, value: '' })}
			/>

			<BetPresentationInput bind:value={presentation} error={form?.fields?.presentation} />
		{/if}

		<BetTimesInput lockAt={form?.values?.lock_at} deadline={form?.values?.deadline} errors={form?.fields} />

		<button type="submit" disabled={submitting} class={submitClass}>
			{submitting ? 'Adding…' : 'Add bet'}
		</button>
	{/snippet}
</Form>
