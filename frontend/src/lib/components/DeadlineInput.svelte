<script lang="ts">
	import { localInputToIso, toLocalInput } from '#lib/format.ts';
	import { errorClass, inputClass, labelClass, secondaryButtonClass } from '#lib/form.ts';

	// The deadline field of the create and Edit Pool forms (US45): a local time with presets, posted as
	// UTC ISO. With no `value`, it starts one day from now.
	let {
		value = '',
		error,
		onDeadlineChange
	}: { value?: string; error?: string; onDeadlineChange?: (local: string) => void } = $props();

	const HOUR = 60 * 60 * 1000;
	const DAY = 24 * HOUR;
	const presets = [
		['+1 hour', HOUR],
		['+1 day', DAY],
		['+1 week', 7 * DAY]
	] as const;

	let deadlineInput: HTMLInputElement | undefined = $state();
	let localDeadline = $state('');

	function setPreset(offsetMs: number) {
		localDeadline = toLocalInput(new Date(Date.now() + offsetMs).toISOString());
	}

	// Default to one day from now; leave a submitted value untouched on failure.
	$effect(() => {
		localDeadline = value ? toLocalInput(value) : toLocalInput(new Date(Date.now() + DAY).toISOString());
	});
	$effect(() => onDeadlineChange?.(localDeadline));

	// The input holds a local time; post it as UTC ISO, read in the User's zone, not the server's.
	$effect(() => {
		const formElement = deadlineInput?.form;
		if (!formElement) {
			return;
		}
		const postDeadlineAsUtc = (event: FormDataEvent) => {
			event.formData.set('deadline', localInputToIso(String(event.formData.get('deadline'))) ?? '');
		};
		formElement.addEventListener('formdata', postDeadlineAsUtc);
		return () => formElement.removeEventListener('formdata', postDeadlineAsUtc);
	});
</script>

<label for="deadline" class={labelClass}>Deadline</label>
<input
	id="deadline"
	name="deadline"
	type="datetime-local"
	required
	bind:this={deadlineInput}
	bind:value={localDeadline}
	class={inputClass}
	aria-invalid={error ? 'true' : undefined}
/>
<div class="mt-2.5 flex flex-wrap gap-2">
	{#each presets as [name, offset] (name)}
		<button type="button" onclick={() => setPreset(offset)} class={secondaryButtonClass}>{name}</button>
	{/each}
</div>
{#if error}
	<p class={errorClass}>{error}</p>
{/if}
