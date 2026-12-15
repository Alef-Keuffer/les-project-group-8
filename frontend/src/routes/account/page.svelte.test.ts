import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { finishSubmit, submittedAction } from '#lib/components/form-actions.mock.ts';
import AccountPage from './+page.svelte';

vi.mock('$app/forms', () => import('#lib/components/form-actions.mock.ts'));

function renderAccount(confirmBeforeResolution: boolean) {
	return render(AccountPage, {
		data: {
			user: { id: 'u1', name: 'Ana', confirm_before_resolution: confirmBeforeResolution },
			loggedIn: true
		},
		form: null,
		params: {}
	});
}

describe('Account page', () => {
	beforeEach(() => {
		submittedAction.mockClear();
	});

	it('shows the "Ask before resolving a Bet" checkbox checked when the setting is on and saves when toggled', async () => {
		const screen = await renderAccount(true);
		const checkbox = screen.getByRole('checkbox', { name: 'Ask before resolving a Bet' });
		await expect.element(checkbox).toBeChecked();

		await checkbox.click();
		expect(submittedAction).toHaveBeenCalledExactlyOnceWith('?/confirmBeforeResolution');
		await finishSubmit('success');
		await expect.element(checkbox).not.toBeChecked();
	});

	it('shows the checkbox unchecked when the setting is off and submits when toggled back on', async () => {
		const screen = await renderAccount(false);
		const checkbox = screen.getByRole('checkbox', { name: 'Ask before resolving a Bet' });
		await expect.element(checkbox).not.toBeChecked();

		await checkbox.click();
		expect(submittedAction).toHaveBeenCalledExactlyOnceWith('?/confirmBeforeResolution');
		await finishSubmit('success');
		await expect.element(checkbox).toBeChecked();
	});

	it('reverts the checkbox to the persisted state when saving fails', async () => {
		const screen = await renderAccount(true);
		const checkbox = screen.getByRole('checkbox', { name: 'Ask before resolving a Bet' });
		await expect.element(checkbox).toBeChecked();

		await checkbox.click();
		expect(submittedAction).toHaveBeenCalledExactlyOnceWith('?/confirmBeforeResolution');
		await finishSubmit('failure');
		await expect.element(checkbox).toBeChecked();

		await checkbox.click();
		expect(submittedAction).toHaveBeenCalledTimes(2);
		await finishSubmit('success');
		await expect.element(checkbox).not.toBeChecked();
	});
});
