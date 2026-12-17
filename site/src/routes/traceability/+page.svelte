<script lang="ts">
	import { resolve } from '$app/paths';

	// The traceability explorer became the Acceptance Tests line page; old links land there.
	const to = `${resolve('/lines/acceptance')}/`;
</script>

<svelte:head>
	<title>Moved: Acceptance Tests</title>
	<meta http-equiv="refresh" content="0; url={to}" />
</svelte:head>

<p>The traceability explorer is now the <a href={to}>Acceptance Tests line page</a>.</p>
