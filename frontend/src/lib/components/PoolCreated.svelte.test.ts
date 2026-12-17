import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PoolCreated from './PoolCreated.svelte';

const inviteUrl = 'https://pools.example/pools/derby';

describe('PoolCreated', () => {
	afterEach(() => vi.restoreAllMocks());

	it('copies the invitation URL and confirms the copy', async () => {
		const copy = Promise.withResolvers<void>();
		const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockReturnValue(copy.promise);
		const screen = await render(PoolCreated, { inviteUrl });
		await expect.element(screen.getByText('Share the link with friends', { exact: false })).toBeVisible();

		await screen.getByRole('button', { name: 'Copy invite link' }).click();

		await expect.element(screen.getByRole('button', { name: 'Copying…' })).toBeDisabled();
		expect(writeText).toHaveBeenCalledExactlyOnceWith(inviteUrl);
		copy.resolve();
		await expect.element(screen.getByText('Link copied.')).toBeVisible();
	});

	it('selects the URL for manual copying if clipboard access fails', async () => {
		vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Clipboard unavailable'));
		const screen = await render(PoolCreated, { inviteUrl });

		await screen.getByRole('button', { name: 'Copy invite link' }).click();

		await expect.element(screen.getByRole('alert')).toHaveTextContent('Could not copy the link. Copy it manually.');
		const link = screen.getByRole('textbox');
		await expect.element(link).toHaveValue(inviteUrl);
		await expect.element(link).toHaveFocus();
		const input = link.element() as HTMLInputElement;
		expect(input.selectionEnd).toBe(inviteUrl.length);
	});
});
