<script lang="ts">
	import { localInputToIso, toLocalInput } from '#lib/format.ts';
	import { errorClass, inputClass, labelClass, secondaryButtonClass } from '#lib/form.ts';

	// A Bet's own optional Pick lock and deadline (US47), posted as UTC ISO or '' when empty.
	// `saved` holds the Bet's stored times on Edit: a time left as saved is not posted, so it stays
	// as the Creator set it even after the Pool's deadline moved before it (ADR 0016).
	let {
		idPrefix = 'bet',
		lockAt = '',
		deadline = '',
		saved,
		errors = {}
	}: {
		idPrefix?: string;
		lockAt?: string | null;
		deadline?: string | null;
		saved?: { lock_at: string | null; deadline: string | null };
		errors?: { lock_at?: string; deadline?: string };
	} = $props();

	const fields = $derived([
		{ name: 'lock_at', label: 'Bet pick lock (optional)', clear: 'Clear lock', value: lockAt, hint: 'Picks on this bet lock at this time. Leave empty to follow the pool.' },
		{ name: 'deadline', label: 'Bet deadline (optional)', clear: 'Clear deadline', value: deadline, hint: "This bet closes at this time, no later than the pool's deadline. Leave empty to follow the pool." }
	] as const);
	const inputs: Record<string, HTMLInputElement | undefined> = $state({});

	$effect(() => {
		const formElement = inputs.deadline?.form;
		if (!formElement) return;
		const postAsUtc = (event: FormDataEvent) => {
			for (const name of ['lock_at', 'deadline'] as const) {
				const raw = String(event.formData.get(name) ?? '').trim();
				const iso = raw ? (localInputToIso(raw) ?? raw) : '';
				const before = saved?.[name];
				const unchanged = saved && (before ? Date.parse(before) === Date.parse(iso) : iso === '');
				if (unchanged) event.formData.delete(name);
				else event.formData.set(name, iso);
			}
		};
		formElement.addEventListener('formdata', postAsUtc);
		return () => formElement.removeEventListener('formdata', postAsUtc);
	});
</script>

<div class="grid gap-5 border-t border-[var(--border)] pt-5 sm:grid-cols-2">
	{#each fields as field (field.name)}
		{@const id = `${idPrefix}-${field.name}`}
		<div>
			<label for={id} class={labelClass}>{field.label}</label>
			<div class="mt-1.5 flex flex-wrap items-center gap-2">
				<input
					{id}
					name={field.name}
					type="datetime-local"
					bind:this={inputs[field.name]}
					value={field.value ? toLocalInput(field.value) : ''}
					class={[inputClass, 'mt-0 flex-1']}
					aria-invalid={errors[field.name] ? 'true' : undefined}
					aria-describedby={`${id}-hint`}
				/>
				<button
					type="button"
					onclick={() => {
						const input = inputs[field.name];
						if (input) input.value = '';
					}}
					class={secondaryButtonClass}>{field.clear}</button
				>
			</div>
			<p id={`${id}-hint`} class="mt-1 text-xs text-[var(--text-subtle)]">{field.hint}</p>
			{#if errors[field.name]}
				<p class={errorClass}>{errors[field.name]}</p>
			{/if}
		</div>
	{/each}
</div>
