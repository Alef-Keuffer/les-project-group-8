<script lang="ts">
	import { errorClass, inputClass, labelClass } from '#lib/form.ts';
	import { POOL_DESCRIPTION_MAX } from '#lib/pool.ts';

	// The Description field of the create and Edit Pool forms (US49), keeping identical validation attributes and errors.
	let { value = '', error }: { value?: string; error?: string } = $props();
</script>

<label for="description" class={labelClass}>Description (optional)</label>
<textarea
	id="description"
	name="description"
	maxlength={POOL_DESCRIPTION_MAX}
	rows="3"
	class={inputClass}
	aria-invalid={error ? 'true' : undefined}
>{value}</textarea>
{#if error}
	<p class={errorClass}>{error}</p>
{/if}
