<script lang="ts">
	import { localInputToIso, toLocalInput } from '#lib/format.ts';
	import { errorClass, inputClass, labelClass, secondaryButtonClass } from '#lib/form.ts';

	// Optional Pick lock for new and existing pools: a local time posted as UTC ISO, or empty to clear it.
	let { value = '', error }: { value?: string; error?: string } = $props();

	let lockInput: HTMLInputElement | undefined = $state();

	function clearLock() {
		if (lockInput) {
			lockInput.value = '';
		}
	}

	// Post a non-empty local time as UTC ISO, and an empty input as '' so the server clears lock_at.
	$effect(() => {
		const formElement = lockInput?.form;
		if (!formElement) {
			return;
		}
		const postLockAsUtc = (event: FormDataEvent) => {
			const raw = String(event.formData.get('lock_at') ?? '').trim();
			event.formData.set('lock_at', raw ? (localInputToIso(raw) ?? raw) : '');
		};
		formElement.addEventListener('formdata', postLockAsUtc);
		return () => formElement.removeEventListener('formdata', postLockAsUtc);
	});
</script>

<label for="lock_at" class={labelClass}>Pick lock (optional)</label>
<div class="mt-1.5 flex flex-wrap items-center gap-2">
	<input
		id="lock_at"
		name="lock_at"
		type="datetime-local"
		bind:this={lockInput}
		value={value ? toLocalInput(value) : ''}
		class={[inputClass, 'mt-0 flex-1']}
		aria-invalid={error ? 'true' : undefined}
		aria-describedby="lock-at-hint"
	/>
	<button type="button" onclick={clearLock} class={secondaryButtonClass}>Clear lock</button>
</div>
<p id="lock-at-hint" class="mt-1 text-xs text-[var(--text-subtle)]">
	At this time, members can no longer make or change picks. Picks reveal according to Pick visibility.
	Leave empty to lock picks at the deadline.
</p>
{#if error}
	<p class={errorClass}>{error}</p>
{/if}
