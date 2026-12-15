<script lang="ts">
	import { tick } from 'svelte';
	import {
		labelUsers,
		MAX_USER_SUGGESTIONS,
		MIN_USER_SEARCH,
		searchUsers as defaultSearch,
		type LabeledUser
	} from '#lib/userSearch.ts';
	import type { UserSummary } from '#lib/types.ts';

	// A reusable single-User combobox (US41): its field opens a panel with a filter box and a
	// checkbox list. The filter needs 2+ characters, so the full list of Users is never loaded.
	let {
		id = 'user-typeahead',
		label,
		placeholder = label,
		filterLabel = 'Filter Users',
		selected = null,
		onSelect,
		search = defaultSearch
	}: {
		id?: string;
		label: string;
		placeholder?: string;
		filterLabel?: string;
		selected?: UserSummary | null;
		onSelect: (picked: LabeledUser | null) => void;
		search?: (name: string) => Promise<UserSummary[]>;
	} = $props();

	let open = $state(false);
	let filter = $state('');
	let results = $state<UserSummary[]>([]);
	let active = $state(-1);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let request = 0;
	let root: HTMLDivElement | undefined = $state();
	let trigger: HTMLButtonElement | undefined = $state();
	let filterInput: HTMLInputElement | undefined = $state();

	const panelId = $derived(`${id}-panel`);
	const resultsId = $derived(`${id}-results`);
	const options = $derived(labelUsers(results));
	const optionId = (option: LabeledUser) => `${id}-option-${option.user.id}`;
	const showSelectedOnly = $derived(filter.trim().length < MIN_USER_SEARCH);

	$effect(() => {
		if (!open) return;
		const onPointerDown = (event: PointerEvent) => {
			if (root && !root.contains(event.target as Node)) closePanel();
		};
		document.addEventListener('pointerdown', onPointerDown);
		return () => document.removeEventListener('pointerdown', onPointerDown);
	});

	function resetSearch() {
		request += 1;
		filter = '';
		results = [];
		loading = false;
		error = null;
		active = -1;
	}

	async function openPanel() {
		if (open) return;
		resetSearch();
		open = true;
		await tick();
		filterInput?.focus();
	}

	function closePanel() {
		if (!open) return;
		resetSearch();
		open = false;
	}

	function togglePanel() {
		if (open) closePanel();
		else void openPanel();
	}

	async function runSearch(value: string) {
		const text = value.trim();
		active = -1;
		error = null;
		if (text.length < MIN_USER_SEARCH) {
			request += 1;
			results = [];
			loading = false;
			return;
		}
		const current = ++request;
		results = [];
		loading = true;
		try {
			const found = await search(text);
			if (current !== request) return;
			results = found.slice(0, MAX_USER_SUGGESTIONS);
		} catch (err) {
			if (current !== request) return;
			results = [];
			error = err instanceof Error ? err.message : 'Could not search users.';
		} finally {
			if (current === request) loading = false;
		}
	}

	function handleFilterInput(event: Event) {
		filter = (event.currentTarget as HTMLInputElement).value;
		void runSearch(filter);
	}

	function selectUser(option: LabeledUser) {
		closePanel();
		onSelect(selected?.id === option.user.id ? null : option);
		void tick().then(() => trigger?.focus());
	}

	function clearSelection() {
		closePanel();
		onSelect(null);
		void tick().then(() => trigger?.focus());
	}

	function handleFilterKeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			if (options.length === 0) return;
			event.preventDefault();
			active = active < options.length - 1 ? active + 1 : 0;
		} else if (event.key === 'ArrowUp') {
			if (options.length === 0) return;
			event.preventDefault();
			active = active > 0 ? active - 1 : options.length - 1;
		} else if (event.key === 'Enter') {
			if (active >= 0 && options[active]) {
				event.preventDefault();
				selectUser(options[active]);
			}
		}
	}

	function handlePanelKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			closePanel();
			void tick().then(() => trigger?.focus());
		}
	}

	function handleTriggerKeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			void openPanel();
		}
	}
</script>

<div bind:this={root} class="relative flex flex-col gap-1 sm:w-60">
	<label for={id} class="sr-only">{label}</label>
	<button
		bind:this={trigger}
		id={id}
		type="button"
		role="combobox"
		aria-label={label}
		aria-expanded={open}
		aria-haspopup="dialog"
		aria-controls={open ? panelId : undefined}
		onclick={togglePanel}
		onkeydown={handleTriggerKeydown}
		class={[
			'flex w-full cursor-pointer items-center rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2 pl-3 text-left text-xs outline-none transition focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]',
			selected ? 'pr-14 text-[var(--text)]' : 'pr-8 text-[var(--text-subtle)]'
		]}
	>
		<span class="min-w-0 flex-1 truncate">{selected ? selected.name : placeholder}</span>
	</button>
	{#if selected}
		<button
			type="button"
			aria-label={`Clear ${label} filter`}
			onclick={clearSelection}
			class="absolute top-1/2 right-8 inline-flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-sm leading-none text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
			>×</button
		>
	{/if}
	<svg
		viewBox="0 0 16 16"
		class="pointer-events-none absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-subtle)]"
		fill="none"
		stroke="currentColor"
		stroke-width="1.7"
		aria-hidden="true"
	>
		<path d="m4 6 4 4 4-4" stroke-linecap="round" stroke-linejoin="round" />
	</svg>

	{#if open}
		<div
			id={panelId}
			role="dialog"
			aria-label={`${label} options`}
			tabindex="-1"
			onkeydown={handlePanelKeydown}
			class="absolute top-full left-0 z-30 mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-lg"
		>
			<input
				bind:this={filterInput}
				type="search"
				value={filter}
				oninput={handleFilterInput}
				onkeydown={handleFilterKeydown}
				placeholder="Type 2+ characters…"
				aria-label={filterLabel}
				aria-controls={resultsId}
				aria-activedescendant={active >= 0 && options[active] ? optionId(options[active]) : undefined}
				autocomplete="off"
				spellcheck="false"
				class="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs text-[var(--text)] placeholder:text-[var(--text-subtle)] outline-none transition focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
			/>
			{#if error}
				<p role="alert" class="mt-2 px-1 text-xs text-[var(--danger)]">{error}</p>
			{:else if showSelectedOnly}
				{#if selected}
					<ul id={resultsId} class="mt-2 flex flex-col gap-0.5">
						<li>
							<label
								class="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1.5 text-xs text-[var(--text)] hover:bg-[var(--surface-2)]"
							>
								<input
									type="checkbox"
									checked={true}
									onchange={() => clearSelection()}
									class="h-3.5 w-3.5 rounded border-[var(--border-strong)] bg-[var(--surface)] text-[var(--accent)] checked:border-[var(--accent)] checked:bg-[var(--accent)] focus:ring-[var(--accent)]"
								/>
								<span class="min-w-0 truncate">{selected.name}</span>
							</label>
						</li>
					</ul>
				{/if}
				<p class="mt-2 px-1 text-xs text-[var(--text-muted)]">
					{selected
						? 'Type 2+ characters to find other Users.'
						: 'Type at least 2 characters to find Users.'}
				</p>
			{:else if loading}
				<p class="mt-2 px-1 text-xs text-[var(--text-muted)]">Searching…</p>
			{:else if options.length === 0}
				<p class="mt-2 px-1 text-xs text-[var(--text-muted)]">No users found.</p>
			{:else}
				<ul id={resultsId} class="mt-2 flex max-h-60 flex-col gap-0.5 overflow-y-auto">
					{#each options as option, index (option.user.id)}
						<li>
							<label
								id={optionId(option)}
								class={[
									'flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1.5 text-xs text-[var(--text)]',
									index === active ? 'bg-[var(--surface-2)]' : 'hover:bg-[var(--surface-2)]'
								]}
							>
								<input
									type="checkbox"
									checked={selected?.id === option.user.id}
									onchange={() => selectUser(option)}
									class="h-3.5 w-3.5 rounded border-[var(--border-strong)] bg-[var(--surface)] text-[var(--accent)] checked:border-[var(--accent)] checked:bg-[var(--accent)] focus:ring-[var(--accent)]"
								/>
								<span class="min-w-0 truncate">{option.label}</span>
							</label>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</div>
