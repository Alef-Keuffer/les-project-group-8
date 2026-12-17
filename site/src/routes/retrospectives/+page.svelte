<script lang="ts">
	import { resolve } from '$app/paths';

	// The retrospective chain became the Sprint Retrospective line page; old links land there.
	const to = `${resolve('/lines/retrospective')}/`;
</script>

<svelte:head>
	<title>Moved: Sprint Retrospective</title>
	<meta http-equiv="refresh" content="0; url={to}" />
</svelte:head>

<p>The retrospective chain is now the <a href={to}>Sprint Retrospective line page</a>.</p>
