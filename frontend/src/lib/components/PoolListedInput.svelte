<script lang="ts">
	import { choiceInputClass } from '#lib/form.ts';

	// The Listed toggle of the create and Edit Pool forms (US37, US49). Unticked by default on create.
	let { checked = false }: { checked?: boolean } = $props();
</script>

<div class="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-4">
	<input
		id="listed"
		name="listed"
		type="checkbox"
		{checked}
		aria-describedby="listed-hint"
		class="mt-0.5 h-4 w-4 rounded {choiceInputClass}"
	/>
	<div>
		<label for="listed" class="text-sm font-semibold text-[var(--text)]">Listed</label>
		<p id="listed-hint" class="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
			Anyone can find and read a listed pool. An unlisted one is read only by its members; others with the link
			can ask to join.
		</p>
	</div>
</div>
