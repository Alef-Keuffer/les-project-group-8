<script lang="ts">
	import { errorClass, inputClass, labelClass } from '#lib/form.ts';

	let {
		id = 'statement',
		value = '',
		error
	}: {
		id?: string;
		value?: string;
		error?: string;
	} = $props();
</script>

<div>
	<label for={id} class={labelClass}>Bet statement</label>
	<textarea
		{id}
		name="statement"
		required
		maxlength="500"
		rows="3"
		class={inputClass}
		aria-invalid={error ? 'true' : undefined}
	>{value}</textarea>
	{#if error}
		<p class={errorClass}>{error}</p>
	{/if}
</div>
