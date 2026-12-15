<script lang="ts">
	import { errorClass, inputClass, labelClass } from '#lib/form.ts';
	import { POOL_NAME_MAX } from '#lib/pool.ts';

	// The Name field of the create and Edit Pool forms (US49), keeping identical validation attributes and errors.
	let { value = '', error }: { value?: string; error?: string } = $props();
</script>

<label for="name" class={labelClass}>Name</label>
<input
	id="name"
	name="name"
	required
	maxlength={POOL_NAME_MAX}
	{value}
	class={inputClass}
	aria-invalid={error ? 'true' : undefined}
/>
{#if error}
	<p class={errorClass}>{error}</p>
{/if}
