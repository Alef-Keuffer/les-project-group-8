<script lang="ts">
	import {
		labelUsers,
		MAX_USER_SUGGESTIONS,
		MIN_USER_SEARCH,
		searchUsers as defaultSearch,
		type LabeledUser
	} from '#lib/userSearch.ts';
	import type { UserSummary } from '#lib/types.ts';

	// A reusable User picker (US41): 2+ characters call the User search, never the full list.
	let {
		id = 'user-typeahead',
		label,
		placeholder = label,
		selected = null,
		onSelect,
		search = defaultSearch
	}: {
		id?: string;
		label: string;
		placeholder?: string;
		selected?: UserSummary | null;
		onSelect: (picked: LabeledUser | null) => void;
		search?: (name: string) => Promise<UserSummary[]>;
	} = $props();

	// svelte-ignore state_referenced_locally
	let draft = $state(selected?.name ?? '');
	let results = $state<UserSummary[]>([]);
	let open = $state(false);
	let active = $state(-1);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let request = 0;

	const listboxId = $derived(`${id}-listbox`);
	const options = $derived(labelUsers(results));
	const optionId = (option: LabeledUser) => `${id}-option-${option.user.id}`;

	$effect(() => {
		draft = selected?.name ?? '';
	});

	function close() {
		open = false;
		active = -1;
	}

	function clearSearch() {
		request += 1;
		results = [];
		loading = false;
		error = null;
		close();
	}

	async function runSearch(value: string) {
		const text = value.trim();
		active = -1;
		error = null;
		if (text.length < MIN_USER_SEARCH) {
			request += 1;
			results = [];
			loading = false;
			close();
			return;
		}
		const current = ++request;
		results = [];
		loading = true;
		open = true;
		try {
			const found = await search(text);
			if (current !== request) return;
			results = found.slice(0, MAX_USER_SUGGESTIONS);
			open = true;
		} catch (err) {
			if (current !== request) return;
			results = [];
			error = err instanceof Error ? err.message : 'Could not search users.';
			close();
		} finally {
			if (current === request) loading = false;
		}
	}

	function handleInput(event: Event) {
		draft = (event.currentTarget as HTMLInputElement).value;
		void runSearch(draft);
	}

	function choose(option: LabeledUser) {
		clearSearch();
		draft = option.label;
		onSelect(option);
	}

	function clear() {
		const hadSelection = selected !== null;
		clearSearch();
		draft = '';
		if (hadSelection) onSelect(null);
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			if (options.length === 0) {
				if (draft.trim().length >= MIN_USER_SEARCH) {
					event.preventDefault();
					void runSearch(draft);
				}
				return;
			}
			event.preventDefault();
			open = true;
			active = active < options.length - 1 ? active + 1 : 0;
		} else if (event.key === 'ArrowUp') {
			if (options.length === 0) return;
			event.preventDefault();
			open = true;
			active = active > 0 ? active - 1 : options.length - 1;
		} else if (event.key === 'Enter') {
			if (open && active >= 0 && options[active]) {
				event.preventDefault();
				choose(options[active]);
			}
		} else if (event.key === 'Escape') {
			if (open) {
				event.preventDefault();
				close();
				draft = selected?.name ?? '';
			}
		}
	}

	function handleFocus() {
		if (draft.trim().length >= MIN_USER_SEARCH && options.length > 0) open = true;
	}

	function handleFocusOut(event: FocusEvent) {
		const container = event.currentTarget as HTMLElement;
		const next = event.relatedTarget as Node | null;
		if (!next || !container.contains(next)) {
			close();
			error = null;
			// Removing the clear button also fires focusout; only restore typed text when the input itself blurred.
			if (event.target instanceof HTMLInputElement) draft = selected?.name ?? '';
		}
	}
</script>

<div class="flex flex-col gap-1 sm:w-60" onfocusout={handleFocusOut}>
	<div class="relative">
		<label for={id} class="sr-only">{label}</label>
		<input
			id={id}
			role="combobox"
			type="text"
			value={draft}
			oninput={handleInput}
			onkeydown={handleKeydown}
			onfocus={handleFocus}
			placeholder={placeholder}
			aria-expanded={open}
			aria-controls={open ? listboxId : undefined}
			aria-haspopup="listbox"
			aria-autocomplete="list"
			aria-activedescendant={open && active >= 0 && options[active] ? optionId(options[active]) : undefined}
			autocomplete="off"
			spellcheck="false"
			class="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2 pr-14 pl-3 text-xs text-[var(--text)] placeholder:text-[var(--text-subtle)] outline-none transition focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
		/>
		{#if draft}
			<button
				type="button"
				aria-label={`Clear ${label} filter`}
				onclick={clear}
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
			<ul
				id={listboxId}
				role="listbox"
				aria-label={`${label} suggestions`}
				class="absolute top-full left-0 z-20 max-h-60 w-full overflow-y-auto rounded-b-xl border border-t-0 border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg"
			>
				{#if options.length === 0}
					<li role="presentation" class="px-3 py-1.5 text-xs text-[var(--text-muted)]">
						{loading ? 'Searching…' : 'No users found.'}
					</li>
				{:else}
					{#each options as option, index (option.user.id)}
						<li role="presentation">
							<button
								type="button"
								role="option"
								id={optionId(option)}
								aria-selected={index === active}
								onmouseenter={() => (active = index)}
								onmousedown={(event) => event.preventDefault()}
								onclick={() => choose(option)}
								class={[
									'block w-full cursor-pointer px-3 py-1.5 text-left text-xs text-[var(--text)]',
									index === active ? 'bg-[var(--surface-2)]' : 'hover:bg-[var(--surface-2)]'
								]}
							>
								{option.label}
							</button>
						</li>
					{/each}
				{/if}
			</ul>
		{/if}
	</div>
	{#if error}
		<p role="alert" class="text-xs text-[var(--danger)]">{error}</p>
	{/if}
</div>
