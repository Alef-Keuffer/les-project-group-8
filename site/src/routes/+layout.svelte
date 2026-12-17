<script lang="ts">
	import Versions from '#lib/Versions.svelte';

	let { data, children } = $props();
</script>

<header>
	<Versions current={data.ref} />
</header>

{@render children()}

<style>
	:global(body) {
		font-family: system-ui, sans-serif;
		line-height: 1.5;
		max-width: 60rem;
		margin: 0 auto;
		padding: 1rem;
		color: #1f2328;
		background: #fff;
	}
	:global(table) {
		border-collapse: collapse;
		display: block;
		overflow-x: auto;
	}
	:global(th),
	:global(td) {
		border: 1px solid #d1d9e0;
		padding: 0.25rem 0.5rem;
	}
</style>
