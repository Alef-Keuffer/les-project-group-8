<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import { homeHref, homeQuery } from '#lib/poolQuery.ts';
	import { recordHref } from '#lib/record.ts';
	import { PRODUCT_NAME } from '#lib/site.ts';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	let mobileMenuOpen = $state(false);
	let theme = $state<'dark' | 'light'>('dark');

	// e2e/account.ts waits for this before filling forms, which hydration would reset.
	onMount(() => {
		document.documentElement.dataset.hydrated = 'true';
	});

	$effect(() => {
		theme = document.documentElement.classList.contains('light') ? 'light' : 'dark';
	});

	// Close mobile menu after navigation.
	$effect(() => {
		void currentUrl.href;
		mobileMenuOpen = false;
	});

	const hasUser = $derived(data.user !== null);
	const currentUrl = $derived(page.shallow?.url ?? page.url);
	const isHome = $derived(currentUrl.pathname === '/');
	const currentQuery = $derived(homeQuery(currentUrl.searchParams, hasUser));
	const activeScope = $derived(isHome ? currentQuery.scope : null);
	const exploreHref = $derived(
		isHome ? homeHref(currentQuery, { scope: 'explore' }) : '/?tab=explore'
	);
	const mineHref = $derived(isHome ? homeHref(currentQuery, { scope: 'mine' }) : '/');

	function toggleTheme() {
		const next = theme === 'dark' ? 'light' : 'dark';
		theme = next;
		document.documentElement.classList.toggle('light', next === 'light');
		try {
			localStorage.setItem('les-theme', next);
		} catch {
			// Ignore storage errors in private browsing.
		}
	}

	async function focusSearch() {
		const existing = document.getElementById('pools-search');
		if (existing instanceof HTMLInputElement) {
			existing.scrollIntoView({ behavior: 'smooth', block: 'center' });
			existing.focus();
			return;
		}
		await goto('/#pools-search');
		requestAnimationFrame(() => {
			const input = document.getElementById('pools-search');
			if (input instanceof HTMLInputElement) {
				input.focus();
			}
		});
	}
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>{PRODUCT_NAME}</title>
</svelte:head>

<div class="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--text)]">
	<header class="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md">
		<div class="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
			<div class="flex items-center gap-6">
				<a
					href="/"
					class="inline-flex items-center gap-2.5 text-sm font-bold tracking-tight text-[var(--text)] transition hover:opacity-90"
				>
					<span
						class="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs"
						aria-hidden="true"
					>
						<svg viewBox="0 0 20 20" class="h-4 w-4" fill="none">
							<rect x="2.5" y="4.5" width="15" height="11" rx="2" stroke="currentColor" stroke-width="2" />
							<circle cx="10" cy="10" r="2.2" fill="currentColor" />
							<path d="M5.5 8.5v3M14.5 8.5v3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
						</svg>
					</span>
					<span class="font-mono text-sm leading-tight font-bold sm:whitespace-nowrap">{PRODUCT_NAME}</span>
				</a>

				{#if hasUser}
					<nav aria-label="Pool tabs" class="hidden items-center gap-1 md:flex">
						<a
							href={exploreHref}
							aria-current={activeScope === 'explore' ? 'page' : undefined}
							class={[
								'rounded-lg px-3 py-1.5 text-xs font-medium transition',
								activeScope === 'explore'
									? 'bg-[var(--surface-2)] text-[var(--text)]'
									: 'text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]'
							]}
						>
							Explore
						</a>
						<a
							href={mineHref}
							aria-current={activeScope === 'mine' ? 'page' : undefined}
							class={[
								'rounded-lg px-3 py-1.5 text-xs font-medium transition',
								activeScope === 'mine'
									? 'bg-[var(--surface-2)] text-[var(--text)]'
									: 'text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]'
							]}
						>
							My Pools
						</a>
					</nav>
				{:else}
					<div class="hidden items-center gap-1 md:flex">
						<a
							href="/?tab=explore"
							aria-current={isHome ? 'page' : undefined}
							class={[
								'rounded-lg px-3 py-1.5 text-xs font-medium transition',
								isHome
									? 'bg-[var(--surface-2)] text-[var(--text)]'
									: 'text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]'
							]}
						>
							Explore
						</a>
						<a
							href="/login"
							aria-current={page.url.pathname === '/login' ? 'page' : undefined}
							class={[
								'rounded-lg px-3 py-1.5 text-xs font-medium transition',
								page.url.pathname === '/login'
									? 'bg-[var(--surface-2)] text-[var(--text)]'
									: 'text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]'
							]}
						>
							My pools
						</a>
					</div>
				{/if}
			</div>

			<div class="flex shrink-0 items-center gap-2.5">
				<button
					type="button"
					onclick={focusSearch}
					aria-label="Search pools"
					title="Search pools"
					class="hidden h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)] md:inline-flex"
				>
					<svg viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.8">
						<circle cx="9" cy="9" r="5.5" />
						<path d="m13.5 13.5 3.5 3.5" stroke-linecap="round" />
					</svg>
				</button>

				<a
					href="/pools/new"
					class="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)]"
				>
					<span aria-hidden="true">+</span>
					<span>New pool</span>
				</a>

				<div class="hidden items-center gap-2 md:flex">
					{#if data.loggedIn}
						{#if data.user}
							<a
								href={recordHref(data.user.id)}
								class="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--text)] transition hover:bg-[var(--surface-2)]"
							>
								{data.user.name}
							</a>
						{/if}
						<form method="POST" action="/logout">
							<button
								type="submit"
								class="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
							>
								Log out
							</button>
						</form>
					{:else}
						<a
							href="/login"
							class="rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] transition hover:text-[var(--text)]"
						>
							Log in
						</a>
						<a
							href="/signup"
							class="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)]"
						>
							Sign up
						</a>
					{/if}
				</div>

				<button
					type="button"
					aria-label="Toggle menu"
					aria-expanded={mobileMenuOpen}
					onclick={() => (mobileMenuOpen = !mobileMenuOpen)}
					class="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] transition hover:bg-[var(--surface-2)] md:hidden"
				>
					{#if mobileMenuOpen}
						<svg viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2">
							<path d="M5 5l10 10M15 5L5 15" stroke-linecap="round" />
						</svg>
					{:else}
						<svg viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.8">
							<path d="M3.5 6h13M3.5 10h13M3.5 14h13" stroke-linecap="round" />
						</svg>
					{/if}
				</button>
			</div>
		</div>

		{#if mobileMenuOpen}
			<div class="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-4 md:hidden">
				<div class="flex flex-col gap-2">
					{#if hasUser}
						<a
							href={exploreHref}
							aria-current={activeScope === 'explore' ? 'page' : undefined}
							class={[
								'rounded-lg px-3 py-2 text-sm font-medium',
								activeScope === 'explore'
									? 'bg-[var(--surface-2)] text-[var(--text)]'
									: 'text-[var(--text-muted)]'
							]}
						>
							Explore
						</a>
						<a
							href={mineHref}
							aria-current={activeScope === 'mine' ? 'page' : undefined}
							class={[
								'rounded-lg px-3 py-2 text-sm font-medium',
								activeScope === 'mine'
									? 'bg-[var(--surface-2)] text-[var(--text)]'
									: 'text-[var(--text-muted)]'
							]}
						>
							My Pools
						</a>
					{:else}
						<a
							href="/?tab=explore"
							aria-current={isHome ? 'page' : undefined}
							class={[
								'rounded-lg px-3 py-2 text-sm font-medium',
								isHome ? 'bg-[var(--surface-2)] text-[var(--text)]' : 'text-[var(--text-muted)]'
							]}
						>
							Explore
						</a>
						<a
							href="/login"
							aria-current={page.url.pathname === '/login' ? 'page' : undefined}
							class={[
								'rounded-lg px-3 py-2 text-sm font-medium',
								page.url.pathname === '/login'
									? 'bg-[var(--surface-2)] text-[var(--text)]'
									: 'text-[var(--text-muted)]'
							]}
						>
							My pools
						</a>
					{/if}

					<div class="mt-2 border-t border-[var(--border)] pt-3">
						{#if data.loggedIn}
							<div class="flex items-center justify-between gap-3">
								{#if data.user}
									<a href={recordHref(data.user.id)} class="text-sm font-semibold text-[var(--text)]">
										{data.user.name}
									</a>
								{/if}
								<form method="POST" action="/logout">
									<button
										type="submit"
										class="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs font-semibold text-[var(--text)]"
									>
										Log out
									</button>
								</form>
							</div>
						{:else}
							<div class="grid grid-cols-2 gap-2">
								<a
									href="/login"
									class="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-center text-xs font-semibold text-[var(--text)]"
								>
									Log in
								</a>
								<a
									href="/signup"
									class="rounded-lg bg-[var(--accent)] px-3 py-2 text-center text-xs font-semibold text-[var(--accent-fg)]"
								>
									Sign up
								</a>
							</div>
						{/if}
					</div>
				</div>
			</div>
		{/if}
	</header>

	<main class="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
		{@render children()}
	</main>

	<footer class="border-t border-[var(--border)]">
		<div
			class="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6"
		>
			<span class="font-mono text-xs text-[var(--text-subtle)]">{PRODUCT_NAME}</span>
			<div class="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
				<a href="/?tab=explore" class="hidden transition hover:text-[var(--text)] sm:inline">Explore</a>
				{#if hasUser}
					<a href="/account" class="hidden transition hover:text-[var(--text)] sm:inline">Account</a>
				{/if}
				<a href="/pools/new" class="hidden transition hover:text-[var(--text)] sm:inline">Create pool</a>
				<button
					type="button"
					onclick={toggleTheme}
					aria-label="Toggle color theme"
					class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)]"
				>
					<svg viewBox="0 0 16 16" class="h-3.5 w-3.5" fill="none" aria-hidden="true">
						<circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" />
						<path d="M8 2a6 6 0 0 1 0 12V2Z" fill="currentColor" />
					</svg>
					<span>Theme</span>
				</button>
			</div>
		</div>
	</footer>
</div>
