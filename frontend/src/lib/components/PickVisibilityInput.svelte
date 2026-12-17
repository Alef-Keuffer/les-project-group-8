<script lang="ts">
	import { localInputToIso, toLocalInput } from '#lib/format.ts';
	import { errorClass, inputClass, labelClass } from '#lib/form.ts';
	import { PICK_VISIBILITIES, pickVisibilityLabel, shownPickVisibility } from '#lib/pool.ts';

	// Pick visibility and its optional reveal time (US48), for the create and Edit Pool forms.
	let {
		value = 'at_pool_deadline',
		revealAt = '',
		deadline = '',
		error,
		revealError
	}: {
		value?: string;
		revealAt?: string;
		deadline?: string;
		error?: string;
		revealError?: string;
	} = $props();

	// svelte-ignore state_referenced_locally -- the prop is synced below after a failed submission.
	let selected = $state(shownPickVisibility(value));
	let localReveal = $state('');
	let revealInput: HTMLInputElement | undefined = $state();
	const revealBeforeDeadline = $derived(
		selected === 'at_reveal_time' && new Date(localReveal).getTime() < new Date(deadline).getTime()
	);

	// A failed submission restores the chosen values.
	$effect(() => {
		selected = shownPickVisibility(value);
	});
	$effect(() => {
		localReveal = toLocalInput(revealAt);
	});

	// The reveal input holds a local time with no seconds; post it as UTC ISO, read in the User's
	// zone. If the User left the stored time untouched, post the exact stored ISO instead, so
	// editing another field after Reveal now never truncates its microseconds (US48).
	$effect(() => {
		const formElement = revealInput?.form;
		if (!formElement) {
			return;
		}
		const storedLocal = revealAt ? toLocalInput(revealAt) : '';
		const postRevealAsUtc = (event: FormDataEvent) => {
			if (!event.formData.has('reveal_at')) return;
			const raw = String(event.formData.get('reveal_at'));
			if (revealAt && raw === storedLocal) {
				event.formData.set('reveal_at', revealAt);
				return;
			}
			const iso = localInputToIso(raw);
			if (iso) event.formData.set('reveal_at', iso);
			else event.formData.delete('reveal_at');
		};
		formElement.addEventListener('formdata', postRevealAsUtc);
		return () => formElement.removeEventListener('formdata', postRevealAsUtc);
	});
</script>

<div class="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-4">
	<label for="pick_visibility" class={labelClass}>Pick visibility</label>
	<select id="pick_visibility" name="pick_visibility" bind:value={selected} class={inputClass}>
		{#each PICK_VISIBILITIES as option (option)}
			<option value={option}>{pickVisibilityLabel(option)}</option>
		{/each}
	</select>
	<p class="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
		When everyone else sees Picks and results. Your own Pick is always shown to you.
	</p>
	{#if error}
		<p class={errorClass}>{error}</p>
	{/if}

	{#if selected === 'at_reveal_time'}
		<div class="mt-4">
			<label for="reveal_at" class={labelClass}>Reveal time</label>
			<input
				id="reveal_at"
				name="reveal_at"
				type="datetime-local"
				required
				bind:this={revealInput}
				bind:value={localReveal}
				class={inputClass}
				aria-invalid={revealError ? 'true' : undefined}
				aria-describedby={revealBeforeDeadline ? 'reveal-before-deadline' : undefined}
			/>
			{#if revealBeforeDeadline}
				<p id="reveal-before-deadline" role="status" class="mt-1.5 text-xs text-[var(--text-muted)]">
					Each Bet’s picks stay hidden until it closes. Choose Always to show picks while a Bet is open.
				</p>
			{/if}
			{#if revealError}
				<p class={errorClass}>{revealError}</p>
			{/if}
		</div>
	{/if}
</div>
