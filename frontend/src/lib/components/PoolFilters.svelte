<script lang="ts">
	// Home's tabs and filters (US39), as links: each choice is a URL, so it survives a reload.
	import { homeHref } from '../poolQuery.ts';
	import type { PoolQuery, PoolRoleFilter, PoolScope, PoolStatusFilter } from '../types';
	import {
		segmentedChipActiveClass,
		segmentedChipClass,
		segmentedChipInactiveClass,
		segmentedNavClass
	} from '#lib/components/segmented.ts';

	export type PoolSort = 'default' | 'deadline-asc' | 'deadline-desc' | 'bets-desc' | 'name-asc';
	export type PoolCounts = { open: number; closed: number; all: number };

	let {
		query,
		loggedIn,
		showTabs = true,
		showControls = false,
		counts = null,
		onFilter,
		onSearch,
		name = '',
		regex = false,
		searchError = null,
		sort = $bindable<PoolSort>('default')
	}: {
		query: PoolQuery;
		loggedIn: boolean;
		showTabs?: boolean;
		showControls?: boolean;
		counts?: PoolCounts | null;
		onFilter?: (change: Partial<PoolQuery>) => void;
		/** Called as the User types, and when the regex toggle changes (US40). */
		onSearch?: (change: Partial<PoolQuery>) => void;
		name?: string;
		regex?: boolean;
		searchError?: string | null;
		sort?: PoolSort;
	} = $props();

	// The effects below keep these in step with the URL; the props only seed the first render.
	// svelte-ignore state_referenced_locally
	let draft = $state(name);
	// svelte-ignore state_referenced_locally
	let regexMode = $state(regex);

	$effect(() => {
		draft = name;
	});

	$effect(() => {
		regexMode = regex;
	});

	function handleSearchInput(event: Event) {
		const value = (event.currentTarget as HTMLInputElement).value;
		draft = value;
		onSearch?.({ name: value });
	}

	function handleRegexChange(event: Event) {
		const checked = (event.currentTarget as HTMLInputElement).checked;
		regexMode = checked;
		onSearch?.({ name: draft, regex: checked });
	}

	function handleFilterClick(event: MouseEvent, change: Partial<PoolQuery>) {
		if (!onFilter) return;
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
			return;
		}
		event.preventDefault();
		onFilter(change);
	}

	const tabs: [PoolScope, string][] = [
		['mine', 'My Pools'],
		['explore', 'Explore']
	];
	const statuses: [PoolStatusFilter, string][] = [
		['open', 'Open'],
		['closed', 'Closed'],
		['all', 'All']
	];
	const roles: [PoolRoleFilter, string][] = [
		['all', 'All'],
		['created', 'Created by me'],
		['joined', 'Joined']
	];
</script>

{#if loggedIn && showTabs}
	<nav aria-label="Pool tabs" class="mt-6 flex gap-1 border-b border-[var(--border)]">
		{#each tabs as [scope, label] (scope)}
			<a
				href={homeHref(query, { scope })}
				aria-current={query.scope === scope ? 'page' : undefined}
				class={[
					'-mb-px border-b-2 px-3 pb-2.5 text-sm font-semibold transition',
					query.scope === scope
						? 'border-[var(--accent)] text-[var(--text)]'
						: 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
				]}>{label}</a
			>
		{/each}
	</nav>
{/if}

<div class="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
	<div class="flex flex-wrap items-center gap-3">
		<nav
			aria-label="Status"
			data-sveltekit-preload-data={onFilter ? 'off' : undefined}
			class={['grid w-full grid-cols-3 sm:inline-flex sm:w-auto', segmentedNavClass]}
		>
			{#each statuses as [status, label] (status)}
				<a
					href={homeHref(query, { status })}
					onclick={(event) => handleFilterClick(event, { status })}
					aria-label={label}
					aria-current={query.status === status ? 'true' : undefined}
					class={[
						'inline-flex items-center justify-center gap-1.5',
						segmentedChipClass,
						query.status === status ? segmentedChipActiveClass : segmentedChipInactiveClass
					]}
				>
					<span>{label}</span>
					{#if counts}
						<span
							aria-hidden="true"
							class={[
								'font-mono text-[11px]',
								query.status === status ? 'opacity-80' : 'text-[var(--text-subtle)]'
							]}
						>
							{counts[status]}
						</span>
					{/if}
				</a>
			{/each}
		</nav>

		{#if query.scope === 'mine'}
			<nav
				aria-label="Role"
				data-sveltekit-preload-data={onFilter ? 'off' : undefined}
				class={['inline-flex flex-wrap', segmentedNavClass]}
			>
				{#each roles as [role, label] (role)}
					<a
						href={homeHref(query, { role })}
						onclick={(event) => handleFilterClick(event, { role })}
						aria-current={query.role === role ? 'true' : undefined}
						class={[
							'rounded-lg px-3 py-1.5 text-xs font-medium transition',
							query.role === role
								? 'bg-[var(--surface-2)] text-[var(--text)] font-semibold'
								: 'text-[var(--text-muted)] hover:text-[var(--text)]'
						]}>{label}</a
					>
				{/each}
			</nav>
		{/if}
	</div>

	{#if showControls}
		<div class="flex flex-col gap-2.5">
			<div class="flex flex-col gap-2.5 sm:flex-row sm:items-start">
				<div class="flex flex-1 flex-col gap-1 sm:w-64 sm:flex-none">
					<div class="relative">
						<svg
							viewBox="0 0 20 20"
							class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-subtle)]"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
							aria-hidden="true"
						>
							<circle cx="9" cy="9" r="5.5" />
							<path d="m13.5 13.5 3.5 3.5" stroke-linecap="round" />
						</svg>
						<input
							id="pools-search"
							type="search"
							value={draft}
							oninput={handleSearchInput}
							placeholder="Search pools by name..."
							aria-label="Search pools by name"
							aria-invalid={searchError ? 'true' : undefined}
							aria-describedby={searchError ? 'pools-search-error' : undefined}
							class="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2 pr-3 pl-9 text-xs text-[var(--text)] placeholder:text-[var(--text-subtle)] outline-none transition focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
						/>
					</div>
					{#if searchError}
						<p id="pools-search-error" role="alert" class="text-xs text-[var(--danger)]">{searchError}</p>
					{/if}
				</div>

				<label
					class="inline-flex cursor-pointer items-center gap-2 self-start rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
				>
					<input
						type="checkbox"
						checked={regexMode}
						onchange={handleRegexChange}
						class="h-3.5 w-3.5 cursor-pointer accent-[var(--accent)]"
					/>
					Regex
				</label>

				<div class="relative">
					<select
						bind:value={sort}
						aria-label="Sort pools"
						class="w-full cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2 pr-8 pl-3 text-xs font-medium text-[var(--text)] outline-none transition focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] sm:w-auto"
					>
						<option value="default">Default order</option>
						<option value="deadline-asc">Deadline soonest</option>
						<option value="deadline-desc">Deadline latest</option>
						<option value="bets-desc">Most bets</option>
						<option value="name-asc">Name A–Z</option>
					</select>
				</div>
			</div>
		</div>
	{/if}
</div>
