<script lang="ts">
	import { inputBaseClass } from '#lib/form.ts';
	import type { FullAutoFill } from 'svelte/elements';

	let {
		id = 'password',
		name = 'password',
		autocomplete = 'current-password',
		required = true,
		minlength,
		ariaInvalid
	}: {
		id?: string;
		name?: string;
		autocomplete?: FullAutoFill;
		required?: boolean;
		minlength?: number;
		ariaInvalid?: 'true' | undefined;
	} = $props();

	let showPassword = $state(false);
</script>

<div class="relative mt-1.5">
	<input
		{id}
		{name}
		type={showPassword ? 'text' : 'password'}
		{autocomplete}
		{required}
		{minlength}
		aria-invalid={ariaInvalid}
		class="{inputBaseClass} pr-10"
	/>
	<button
		type="button"
		onclick={() => (showPassword = !showPassword)}
		aria-label={showPassword ? 'Hide password' : 'Show password'}
		aria-pressed={showPassword}
		class="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-[var(--text-muted)] transition hover:text-[var(--text)] focus:outline-none focus-visible:text-[var(--accent)]"
	>
		{#if showPassword}
			<svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
				<path
					d="M3 3l18 18M10.58 10.58a2 2 0 0 0 2.83 2.83M9.88 5.09A10.94 10.94 0 0 1 12 4.9c5.25 0 9.27 3.63 10.5 7.1a11.7 11.7 0 0 1-3.16 4.56M6.61 6.61A11.74 11.74 0 0 0 1.5 12c1.23 3.47 5.25 7.1 10.5 7.1 1.61 0 3.13-.34 4.5-.95"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
		{:else}
			<svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
				<path
					d="M1.5 12C2.73 8.53 6.75 4.9 12 4.9s9.27 3.63 10.5 7.1c-1.23 3.47-5.25 7.1-10.5 7.1S2.73 15.47 1.5 12Z"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
				<circle cx="12" cy="12" r="3" />
			</svg>
		{/if}
	</button>
</div>
