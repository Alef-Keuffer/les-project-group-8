<script lang="ts">
	import { errorClass, inputClass, labelClass, secondaryButtonClass } from '#lib/form.ts';

	export type OptionRow = { key: number; value: string };

	let {
		idPrefix = 'bet',
		rows = $bindable<OptionRow[]>(),
		disabled = false,
		error,
		onAdd
	}: {
		idPrefix?: string;
		rows: OptionRow[];
		disabled?: boolean;
		error?: string;
		onAdd: () => void;
	} = $props();
</script>

<fieldset class="border-t border-[var(--border)] pt-5">
	<legend class={labelClass}>Answer options</legend>
	<p class="mt-1 text-xs text-[var(--text-muted)]">
		Add 2–10 different options in the order participants will see them.
	</p>
	<div class="mt-3 grid gap-3">
		{#each rows as row, index (row.key)}
			<div>
				<label for={`${idPrefix}-option-${row.key}`} class={labelClass}>Option {index + 1}</label>
				<div class="flex items-center gap-2">
					<input
						id={`${idPrefix}-option-${row.key}`}
						name="options"
						required={!disabled}
						{disabled}
						maxlength="100"
						bind:value={row.value}
						class={inputClass}
						aria-invalid={error ? 'true' : undefined}
					/>
					{#if !disabled && rows.length > 2}
						<button
							type="button"
							onclick={() => (rows = rows.filter((item) => item.key !== row.key))}
							class="mt-1.5 shrink-0 {secondaryButtonClass}"
						>
							Remove
						</button>
					{/if}
				</div>
			</div>
		{/each}
	</div>
	{#if !disabled && rows.length < 10}
		<button type="button" onclick={onAdd} class="mt-3 {secondaryButtonClass}">
			+ Add option
		</button>
	{/if}
	{#if error}
		<p class={errorClass}>{error}</p>
	{/if}
</fieldset>
