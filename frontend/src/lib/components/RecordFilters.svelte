<script lang="ts">
	// Another User's Record over all their Pools, only the listed ones, or the ones played
	// together (US34). Links, like home's filters: each choice is a URL, so it survives a reload.
	import { recordHref, type RecordFilter } from '#lib/record.ts';
	import {
		segmentedChipActiveClass,
		segmentedChipClass,
		segmentedChipInactiveClass,
		segmentedNavClass
	} from '#lib/components/segmented.ts';

	let { userId, filter }: { userId: string; filter: RecordFilter } = $props();

	const filters: [RecordFilter, string][] = [
		['all', 'All'],
		['listed', 'Listed'],
		['together', 'Played together']
	];
</script>

<nav
	aria-label="Pools to count"
	class={['mt-6 flex w-fit max-w-full flex-wrap', segmentedNavClass]}
>
	{#each filters as [value, label] (value)}
		<a
			href={recordHref(userId, value)}
			aria-current={filter === value ? 'true' : undefined}
			class={[segmentedChipClass, filter === value ? segmentedChipActiveClass : segmentedChipInactiveClass]}>{label}</a
		>
	{/each}
</nav>
