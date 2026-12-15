import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PasswordInput from './PasswordInput.svelte';

describe('PasswordInput', () => {
	it('renders a password input by default with a Show password toggle', async () => {
		const screen = await render(PasswordInput);
		const input = screen.container.querySelector('input');
		expect(input).not.toBeNull();
		expect(input?.getAttribute('type')).toBe('password');

		const toggle = screen.getByRole('button', { name: 'Show password' });
		await expect.element(toggle).toBeVisible();
		await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
	});

	it('toggles visibility between password and text when clicked', async () => {
		const screen = await render(PasswordInput);
		const input = screen.container.querySelector('input');
		expect(input?.getAttribute('type')).toBe('password');

		await screen.getByRole('button', { name: 'Show password' }).click();
		expect(input?.getAttribute('type')).toBe('text');
		const hideButton = screen.getByRole('button', { name: 'Hide password' });
		await expect.element(hideButton).toHaveAttribute('aria-pressed', 'true');

		await hideButton.click();
		expect(input?.getAttribute('type')).toBe('password');
		await expect.element(screen.getByRole('button', { name: 'Show password' })).toHaveAttribute('aria-pressed', 'false');
	});

	it('forwards id, name, autocomplete, required, minlength, and ariaInvalid props', async () => {
		const screen = await render(PasswordInput, {
			id: 'signup-password',
			name: 'user_password',
			autocomplete: 'new-password',
			required: false,
			minlength: 12,
			ariaInvalid: 'true'
		});
		const input = screen.container.querySelector('input');
		expect(input?.getAttribute('id')).toBe('signup-password');
		expect(input?.getAttribute('name')).toBe('user_password');
		expect(input?.getAttribute('autocomplete')).toBe('new-password');
		expect(input?.hasAttribute('required')).toBe(false);
		expect(input?.getAttribute('minlength')).toBe('12');
		expect(input?.getAttribute('aria-invalid')).toBe('true');
	});
});
