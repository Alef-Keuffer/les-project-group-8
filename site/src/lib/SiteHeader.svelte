<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Versions from './Versions.svelte';

	let { current }: { current: string } = $props();

	// `route` is the route id, which marks the page on show: a prerendered href is relative, so not comparable.
	const pages = [
		{ route: '/', href: resolve('/'), label: 'Lines' },
		{
			route: '/lines/retrospective',
			href: resolve('/lines/retrospective'),
			label: 'Sprint Retrospective'
		},
		{ route: '/gallery', href: resolve('gallery/'), label: 'Story gallery' },
		{ route: '/lines/acceptance', href: resolve('/lines/acceptance'), label: 'Acceptance Tests' },
		{ route: '/progress', href: resolve('progress/'), label: 'MVP burn-up' },
		{ route: '/iterations', href: resolve('iterations/'), label: 'Iterations' }
	];
</script>

<header>
	<div class="wrap bar">
		<a class="brand" href={resolve('/')}>
			<span class="mark" aria-hidden="true">
				<!-- The frontend's logo (frontend/src/routes/+layout.svelte). -->
				<svg viewBox="0 0 20 20" fill="none">
					<rect
						x="2.5"
						y="4.5"
						width="15"
						height="11"
						rx="2"
						stroke="currentColor"
						stroke-width="2"
					/>
					<circle cx="10" cy="10" r="2.2" fill="currentColor" />
					<path
						d="M5.5 8.5v3M14.5 8.5v3"
						stroke="currentColor"
						stroke-width="1.6"
						stroke-linecap="round"
					/>
				</svg>
			</span>
			<span>PoolWithFriends <span class="sub">/ build log</span></span>
		</a>
		<Versions {current} />
	</div>
	<nav class="wrap" aria-label="Pages">
		{#each pages as { route, href, label } (route)}
			<a {href} aria-current={page.route.id === route ? 'page' : undefined}>{label}</a>
		{/each}
	</nav>
</header>

<style>
	header {
		position: sticky;
		top: 0;
		z-index: 10;
		background: color-mix(in srgb, var(--bg) 88%, transparent);
		backdrop-filter: blur(10px);
		border-bottom: 1px solid var(--border);
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 16px;
		padding-top: 12px;
		padding-bottom: 8px;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		font: 700 14px var(--font-mono);
		text-decoration: none;
	}
	.mark {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 6px;
		background: var(--accent);
		color: var(--accent-fg);
	}
	.mark svg {
		width: 16px;
		height: 16px;
	}
	.sub {
		font-weight: 400;
		color: var(--text-muted);
	}
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 0 20px;
		padding-bottom: 6px;
	}
	nav a {
		font: 500 12px/2 var(--font-mono);
		text-decoration: none;
		color: var(--text-muted);
		border-bottom: 2px solid transparent;
	}
	nav a:hover {
		color: var(--text);
	}
	nav a[aria-current='page'] {
		color: var(--text);
		border-bottom-color: var(--accent);
	}
</style>
