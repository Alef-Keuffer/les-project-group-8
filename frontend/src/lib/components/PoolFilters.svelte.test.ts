import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PoolFilters from './PoolFilters.svelte';

const mine = {
	scope: 'mine',
	status: 'all',
	role: 'all',
	name: '',
	regex: false,
	creator: '',
	creatorName: '',
	member: '',
	memberName: ''
} as const;

describe('PoolFilters', () => {
	it('shows both tabs when logged in, My Pools first and current', async () => {
		const screen = await render(PoolFilters, { query: mine, loggedIn: true });
		const tabs = screen.getByRole('navigation', { name: 'Pool tabs' }).getByRole('link');
		await expect.element(tabs.nth(0)).toHaveTextContent('My Pools');
		await expect.element(tabs.nth(0)).toHaveAttribute('aria-current', 'page');
		await expect.element(tabs.nth(1)).toHaveAttribute('href', '/?tab=explore');
	});

	it('shows only Explore when logged out: no tabs and no role filter', async () => {
		const screen = await render(PoolFilters, { query: { ...mine, scope: 'explore' }, loggedIn: false });
		await expect.element(screen.getByRole('navigation', { name: 'Pool tabs' })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('navigation', { name: 'Role' })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('link', { name: 'Closed' })).toHaveAttribute('href', '/?tab=explore&status=closed');
	});

	it('links each filter to the list it shows, marking the current one', async () => {
		const screen = await render(PoolFilters, { query: { ...mine, status: 'open' }, loggedIn: true });
		await expect.element(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('aria-current', 'true');
		await expect.element(screen.getByRole('link', { name: 'All' }).first()).toHaveAttribute('href', '/');
		await expect.element(screen.getByRole('link', { name: 'Created by me' })).toHaveAttribute('href', '/?status=open&role=created');
		await expect.element(screen.getByRole('link', { name: 'Joined' })).toHaveAttribute('href', '/?status=open&role=joined');
	});

	it('intercepts status and role clicks when onFilter is provided and disables hover preloading', async () => {
		const onFilter = vi.fn();
		const screen = await render(PoolFilters, { query: mine, loggedIn: true, onFilter });

		const statusNav = screen.getByRole('navigation', { name: 'Status' });
		const roleNav = screen.getByRole('navigation', { name: 'Role' });
		await expect.element(statusNav).toHaveAttribute('data-sveltekit-preload-data', 'off');
		await expect.element(roleNav).toHaveAttribute('data-sveltekit-preload-data', 'off');

		await screen.getByRole('link', { name: 'Closed' }).click();
		expect(onFilter).toHaveBeenCalledWith({ status: 'closed' });

		await screen.getByRole('link', { name: 'Created by me' }).click();
		expect(onFilter).toHaveBeenCalledWith({ role: 'created' });
	});

	it('lets modified clicks through to normal browser link behavior', async () => {
		const onFilter = vi.fn();
		const screen = await render(PoolFilters, { query: mine, loggedIn: true, onFilter });

		const closedLink = screen.getByRole('link', { name: 'Closed' }).element() as HTMLAnchorElement;
		const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true });
		closedLink.addEventListener('click', (e) => e.preventDefault(), { once: true });
		closedLink.dispatchEvent(event);

		expect(onFilter).not.toHaveBeenCalled();
	});

	it('searches by name, with /slashes/ for regex mode', async () => {
		const onSearch = vi.fn();
		const screen = await render(PoolFilters, {
			query: mine,
			loggedIn: true,
			showControls: true,
			onSearch
		});

		const input = screen.getByRole('searchbox', { name: 'Search pools by name' });
		await input.fill('cup');
		expect(onSearch).toHaveBeenLastCalledWith({ name: 'cup', regex: false });

		await input.fill('/^world/');
		expect(onSearch).toHaveBeenLastCalledWith({ name: '^world', regex: true });
	});

	it('shows the slashes around a regex and the search error under the box', async () => {
		const screen = await render(PoolFilters, {
			query: { ...mine, name: '(', regex: true },
			loggedIn: true,
			showControls: true,
			name: '(',
			regex: true,
			searchError: 'Invalid search pattern'
		});

		expect(
			(screen.getByRole('searchbox', { name: 'Search pools by name' }).element() as HTMLInputElement).value
		).toBe('/(/');
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Invalid search pattern');
	});

	it('keeps the search and regex mode in the tab and filter links', async () => {
		const screen = await render(PoolFilters, {
			query: { ...mine, name: 'cup', regex: true },
			loggedIn: true
		});

		await expect
			.element(screen.getByRole('link', { name: 'Open' }))
			.toHaveAttribute('href', '/?status=open&name=cup&regex=true');
		await expect
			.element(screen.getByRole('link', { name: 'Closed', exact: true }))
			.toHaveAttribute('href', '/?status=closed&name=cup&regex=true');
		await expect
			.element(screen.getByRole('navigation', { name: 'Pool tabs' }).getByRole('link', { name: 'Explore' }))
			.toHaveAttribute('href', '/?tab=explore&name=cup&regex=true');
	});

	it('picks a Creator from the combobox and reports the Creator filter change', async () => {
		const onCreator = vi.fn();
		const searchUsers = vi.fn(async () => [{ id: 'u-ana', name: 'Ana Silva' }]);
		const screen = await render(PoolFilters, {
			query: mine,
			loggedIn: true,
			showControls: true,
			onCreator,
			searchUsers
		});

		await screen.getByRole('combobox', { name: 'Created by' }).click();
		await screen.getByRole('searchbox', { name: 'Filter Users' }).fill('an');
		const option = screen.getByRole('checkbox', { name: 'Ana Silva' });
		await expect.element(option).toBeVisible();
		await option.click();

		expect(searchUsers).toHaveBeenCalledWith('an');
		expect(onCreator).toHaveBeenLastCalledWith({ creator: 'u-ana', creatorName: 'Ana Silva' });
	});

	it('shows the chosen Creator and clears the filter', async () => {
		const onCreator = vi.fn();
		const screen = await render(PoolFilters, {
			query: { ...mine, creator: 'u-ana', creatorName: 'Ana Silva' },
			loggedIn: true,
			showControls: true,
			onCreator
		});

		await expect.element(screen.getByRole('combobox', { name: 'Created by' })).toHaveTextContent('Ana Silva');
		await screen.getByRole('button', { name: 'Clear Created by filter' }).click();
		expect(onCreator).toHaveBeenCalledWith({ creator: '', creatorName: '' });
	});

	it('picks a Member from the combobox and reports the Member filter change', async () => {
		const onMember = vi.fn();
		const onCreator = vi.fn();
		const searchUsers = vi.fn(async () => [{ id: 'u-ben', name: 'Ben Costa' }]);
		const screen = await render(PoolFilters, {
			query: mine,
			loggedIn: true,
			showControls: true,
			onMember,
			onCreator,
			searchUsers
		});

		await screen.getByRole('combobox', { name: 'Member' }).click();
		const dialog = screen.getByRole('dialog', { name: 'Member options' });
		await expect.element(dialog).toBeVisible();
		await dialog.getByRole('searchbox', { name: 'Filter Member Users' }).fill('be');
		const option = dialog.getByRole('checkbox', { name: 'Ben Costa' });
		await expect.element(option).toBeVisible();
		await option.click();

		expect(searchUsers).toHaveBeenCalledWith('be');
		expect(onMember).toHaveBeenLastCalledWith({ member: 'u-ben', memberName: 'Ben Costa' });
		expect(onCreator).not.toHaveBeenCalled();
	});

	it('shows the chosen Member and clears the filter', async () => {
		const onMember = vi.fn();
		const screen = await render(PoolFilters, {
			query: { ...mine, member: 'u-ben', memberName: 'Ben Costa' },
			loggedIn: true,
			showControls: true,
			onMember
		});

		await expect.element(screen.getByRole('combobox', { name: 'Member' })).toHaveTextContent('Ben Costa');
		await screen.getByRole('button', { name: 'Clear Member filter' }).click();
		expect(onMember).toHaveBeenCalledWith({ member: '', memberName: '' });
	});

	it('keeps the Member filter and its label in the tab and filter links', async () => {
		const screen = await render(PoolFilters, {
			query: { ...mine, member: 'u-ben', memberName: 'Ben Costa' },
			loggedIn: true
		});

		await expect
			.element(screen.getByRole('link', { name: 'Open' }))
			.toHaveAttribute('href', '/?status=open&member=u-ben&memberName=Ben+Costa');
		await expect
			.element(screen.getByRole('navigation', { name: 'Pool tabs' }).getByRole('link', { name: 'Explore' }))
			.toHaveAttribute('href', '/?tab=explore&member=u-ben&memberName=Ben+Costa');
	});
});
