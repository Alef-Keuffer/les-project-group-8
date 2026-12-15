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

	let draft = $state('');
	let results = $state<UserSummary[]>([]);
	let open = $state(false);
	let active = $state(-1);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let request = 0;

	const listboxId = $derived(`${id}-listbox`);
	const options = $derived(labelUsers(results));
	const optionId = (option: LabeledUser) => `${id}-option-${option.user.id}`;

	function close() {
		open = false;
		active = -1;
	}

	function reset() {
		request += 1;
		draft = '';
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
		reset();
		onSelect(option);
	}

	function clear() {
		reset();
		onSelect(null);
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			if (options.length === 0) return;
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
			}
		}
	}

	function handleFocus() {
		if (draft.trim().length >= MIN_USER_SEARCH && options.length > 0) open = true;
	}

	function handleFocusOut(event: FocusEvent) {
		const container = event.currentTarget as HTMLElement;
		const next = event.relatedTarget as Node | null;
		if (!next || !container.contains(next)) close();
	}
</script>

<div class="flex flex-col gap-1 sm:w-60" onfocusout={handleFocusOut}>
	<div class="relative">
		<input
			id={id}
			role="combobox"
			type="text"
			value={draft}
			oninput={handleInput}
			onkeydown={handleKeydown}
			onfocus={handleFocus}
			placeholder={placeholder}
			aria-label={label}
			aria-expanded={open}
			aria-controls={open ? listboxId : undefined}
			aria-autocomplete="list"
			aria-activedescendant={open && active >= 0 && options[active] ? optionId(options[active]) : undefined}
			autocomplete="off"
			spellcheck="false"
			class="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-subtle)] outline-none transition focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
		/>
		{#if open}
			<ul
				id={listboxId}
				role="listbox"
				aria-label={`${label} suggestions`}
				class="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg"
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
	{#if selected}
		<div class="flex flex-wrap items-center gap-1.5">
			<span
				class="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] text-[var(--text)]"
			>
				<span class="text-[var(--text-muted)]">{label}:</span>
				<span class="font-semibold">{selected.name}</span>
				<button
					type="button"
					aria-label={`Clear ${label} filter`}
					onclick={clear}
					class="ml-0.5 cursor-pointer text-[var(--text-muted)] hover:text-[var(--text)]">×</button
				>
			</span>
		</div>
	{/if}
	{#if error}
		<p role="alert" class="text-xs text-[var(--danger)]">{error}</p>
	{/if}
</div>
