<script lang="ts">
	import '../../../frontend/src/tokens.css';
	import '#lib/site.css';
	import SiteHeader from '#lib/SiteHeader.svelte';

	let { data, children } = $props();
</script>

<SiteHeader current={data.ref} />

<div class="wrap page">
	{@render children()}
</div>

<style>
	.page {
		padding-top: 8px;
		padding-bottom: 48px;
	}
</style>
