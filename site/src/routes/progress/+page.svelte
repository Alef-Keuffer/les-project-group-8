<script lang="ts">
	import { resolve } from '$app/paths';

	// The MVP burn-up became the Product Increment line page's main visual; old links land there.
	const to = `${resolve('/lines/increment')}/#burnup`;
</script>

<svelte:head>
	<title>Moved: Product Increment</title>
	<meta http-equiv="refresh" content="0; url={to}" />
</svelte:head>

<p>The MVP burn-up is now on the <a href={to}>Product Increment line page</a>.</p>
