<script lang="ts">
	import { choiceInputClass, errorClass, labelClass } from '#lib/form.ts';
	import type { BetPresentation } from '#lib/types.ts';

	let {
		value = $bindable<BetPresentation>('radio'),
		error
	}: {
		value?: BetPresentation;
		error?: string;
	} = $props();
</script>

<fieldset class="border-t border-[var(--border)] pt-5">
	<legend class={labelClass}>Presentation</legend>
	<div class="mt-2.5 flex flex-wrap gap-5">
		<label class="flex cursor-pointer items-center gap-2 text-sm text-[var(--text)]">
			<input
				type="radio"
				name="presentation"
				value="radio"
				bind:group={value}
				class={choiceInputClass}
			/>
			Radio buttons
		</label>
		<label class="flex cursor-pointer items-center gap-2 text-sm text-[var(--text)]">
			<input
				type="radio"
				name="presentation"
				value="dropdown"
				bind:group={value}
				class={choiceInputClass}
			/>
			Dropdown
		</label>
	</div>
	{#if error}
		<p class={errorClass}>{error}</p>
	{/if}
</fieldset>
