<script lang="ts">
	import { choiceInputClass, errorClass, labelClass } from '#lib/form.ts';
	import type { AnswerType } from '#lib/types.ts';

	let {
		value = $bindable<AnswerType>('choice'),
		error
	}: {
		value?: AnswerType;
		error?: string;
	} = $props();
</script>

<fieldset class="border-t border-[var(--border)] pt-5">
	<legend class={labelClass}>Answer type</legend>
	<div class="mt-2.5 flex flex-wrap gap-5">
		<label class="flex cursor-pointer items-center gap-2 text-sm text-[var(--text)]">
			<input
				type="radio"
				name="answer_type"
				value="choice"
				bind:group={value}
				class={choiceInputClass}
			/>
			Multiple choice
		</label>
		<label class="flex cursor-pointer items-center gap-2 text-sm text-[var(--text)]">
			<input
				type="radio"
				name="answer_type"
				value="text"
				bind:group={value}
				class={choiceInputClass}
			/>
			Free text
		</label>
	</div>
	{#if error}
		<p class={errorClass}>{error}</p>
	{/if}
</fieldset>
