<script lang="ts">
	import { resolve } from '$app/paths';

	// The story gallery became the Product Increment line page's delivered stories; old links land there.
	// No #delivered: a build without increment.json has no such section, and prerender rejects the dead anchor.
	const to = `${resolve('/lines/increment')}/`;
</script>

<svelte:head>
	<title>Moved: Product Increment</title>
	<meta http-equiv="refresh" content="0; url={to}" />
</svelte:head>

<p>The story gallery is now on the <a href={to}>Product Increment line page</a>.</p>
