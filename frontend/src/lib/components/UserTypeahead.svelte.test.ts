import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import UserTypeahead from './UserTypeahead.svelte';

const alef = { id: '3f9a1c2d-0000-4000-8000-000000000001', name: 'alef' };
const alefTwo = { id: '3f9a2c2d-0000-4000-8000-000000000002', name: 'alef' };
const ana = { id: '9b8c7d6e-0000-4000-8000-000000000003', name: 'Ana' };

async function open(screen: Awaited<ReturnType<typeof render>>) {
	await screen.getByRole('combobox', { name: 'Created by' }).click();
	return screen.getByRole('searchbox', { name: 'Filter Users' });
}

describe('UserTypeahead', () => {
	it('opens a panel with a filter box and only searches from 2 characters', async () => {
		const search = vi.fn(async () => [ana]);
		const screen = await render(UserTypeahead, { label: 'Created by', search, onSelect: vi.fn() });
		const trigger = screen.getByRole('combobox', { name: 'Created by' });

		await expect.element(trigger).toHaveAttribute('aria-expanded', 'false');
		await trigger.click();
		await expect.element(trigger).toHaveAttribute('aria-expanded', 'true');
		await expect.element(screen.getByRole('dialog', { name: 'Created by options' })).toBeVisible();
		await expect.element(screen.getByText('Type at least 2 characters to find Users.')).toBeVisible();
		expect(search).not.toHaveBeenCalled();

		const filter = screen.getByRole('searchbox', { name: 'Filter Users' });
		await filter.fill('a');
		await expect.element(screen.getByText('Type at least 2 characters to find Users.')).toBeVisible();
		expect(search).not.toHaveBeenCalled();

		await filter.fill('an');
		await expect.element(screen.getByRole('checkbox', { name: 'Ana' })).toBeVisible();
		const input = filter.element() as HTMLInputElement;
		expect(input.hasAttribute('aria-controls')).toBe(false);
		expect(input.hasAttribute('aria-activedescendant')).toBe(false);
		expect(search).toHaveBeenCalledTimes(1);
		expect(search).toHaveBeenCalledWith('an');
	});

	it('shows duplicate names with their shortest id tag, unique names plain, and at most 10 boxes', async () => {
		const many = Array.from({ length: 9 }, (_, index) => ({
			id: `1111111${index}-0000-4000-8000-00000000000${index}`,
			name: `User ${index}`
		}));
		const search = vi.fn(async () => [alef, alefTwo, ana, ...many]);
		const screen = await render(UserTypeahead, { label: 'Created by', search, onSelect: vi.fn() });
		const filter = await open(screen);

		await filter.fill('al');

		await expect.element(screen.getByRole('checkbox', { name: 'alef #3f9a1' })).toBeVisible();
		await expect.element(screen.getByRole('checkbox', { name: 'alef #3f9a2' })).toBeVisible();
		await expect.element(screen.getByRole('checkbox', { name: 'Ana' })).toBeVisible();
		expect(screen.getByRole('checkbox').elements().length).toBe(10);
	});

	it('picks an option with the keyboard, and Escape closes the panel', async () => {
		const onSelect = vi.fn();
		const search = vi.fn(async () => [ana, alef]);
		const screen = await render(UserTypeahead, { label: 'Created by', search, onSelect });
		const filter = await open(screen);

		await filter.fill('an');
		await expect.element(screen.getByRole('checkbox', { name: 'Ana' })).toBeVisible();
		await userEvent.keyboard('{Tab}');
		await expect.element(screen.getByRole('checkbox', { name: 'Ana' })).toHaveFocus();
		await userEvent.keyboard('{Space}');

		expect(onSelect).toHaveBeenCalledWith({ user: ana, label: 'Ana' });
		await expect.element(screen.getByRole('dialog', { name: 'Created by options' })).not.toBeInTheDocument();

		await open(screen);
		await expect.element(screen.getByRole('dialog', { name: 'Created by options' })).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await expect.element(screen.getByRole('dialog', { name: 'Created by options' })).not.toBeInTheDocument();
	});

	it('closes the panel when Tab moves focus out of it', async () => {
		const search = vi.fn(async () => [ana, alef]);
		const screen = await render(UserTypeahead, { label: 'Created by', search, onSelect: vi.fn() });
		const filter = await open(screen);

		await filter.fill('al');
		await expect.element(screen.getByRole('checkbox', { name: 'Ana' })).toBeVisible();
		await userEvent.keyboard('{Tab}{Tab}{Tab}');

		await expect.element(screen.getByRole('dialog', { name: 'Created by options' })).not.toBeInTheDocument();
	});

	it('shows the selected User in the field, checks it in the panel, and clears or replaces it', async () => {
		const onSelect = vi.fn();
		const search = vi.fn(async () => [alef, alefTwo]);
		const screen = await render(UserTypeahead, {
			label: 'Created by',
			search,
			selected: alef,
			onSelect
		});
		const trigger = screen.getByRole('combobox', { name: 'Created by' });

		await expect.element(trigger).toHaveTextContent('alef');
		const filter = await open(screen);
		const checked = screen.getByRole('checkbox', { name: 'alef' });
		await expect.element(checked).toBeChecked();
		await expect.element(screen.getByText('Type 2+ characters to find other Users.')).toBeVisible();
		await checked.click();
		expect(onSelect).toHaveBeenLastCalledWith(null);

		await screen.rerender({ label: 'Created by', search, selected: null, onSelect });
		await expect.element(trigger).toHaveTextContent('Created by');
		const filterAgain = await open(screen);
		await filterAgain.fill('al');
		await screen.getByRole('checkbox', { name: 'alef #3f9a2' }).click();
		expect(onSelect).toHaveBeenLastCalledWith({ user: alefTwo, label: 'alef #3f9a2' });
	});

	it('clears a selected User from the field button', async () => {
		const onSelect = vi.fn();
		const screen = await render(UserTypeahead, {
			label: 'Created by',
			search: vi.fn(async () => []),
			selected: ana,
			onSelect
		});

		await screen.getByRole('button', { name: 'Clear Created by filter' }).click();
		expect(onSelect).toHaveBeenCalledWith(null);
	});

	it('says when no User matches, and shows a search error', async () => {
		const search = vi
			.fn()
			.mockResolvedValueOnce([])
			.mockRejectedValueOnce(new Error('Could not search users.'));
		const screen = await render(UserTypeahead, { label: 'Created by', search, onSelect: vi.fn() });
		const filter = await open(screen);

		await filter.fill('zz');
		await expect.element(screen.getByText('No users found.')).toBeVisible();

		await filter.fill('an');
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Could not search users.');
	});
});
