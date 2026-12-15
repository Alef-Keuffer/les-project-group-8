import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import EmptyPoolWarning from './EmptyPoolWarning.svelte';

describe('EmptyPoolWarning', () => {
	it('warns the Creator of an open Pool with no Bets to add a Bet (55.1)', async () => {
		const screen = await render(EmptyPoolWarning, {
			isCreator: true,
			status: 'OPEN',
			betCount: 0
		});

		const banner = screen.getByRole('status');
		await expect.element(banner).toBeVisible();
		await expect.element(banner).toHaveTextContent('This pool has no bets yet. Add a bet before sharing it.');
		await expect.element(screen.getByRole('link', { name: 'Add a bet' })).toHaveAttribute('href', '#add-bet-heading');
	});

	it('disappears once a Bet exists (55.2)', async () => {
		const screen = await render(EmptyPoolWarning, {
			isCreator: true,
			status: 'OPEN',
			betCount: 0
		});
		await expect.element(screen.getByRole('status')).toBeVisible();

		await screen.rerender({ isCreator: true, status: 'OPEN', betCount: 1 });
		await expect.element(screen.getByRole('status')).not.toBeInTheDocument();
	});

	it('does not show for a Pool the viewer did not create (55.3)', async () => {
		const screen = await render(EmptyPoolWarning, {
			isCreator: false,
			status: 'OPEN',
			betCount: 0
		});

		await expect.element(screen.getByRole('status')).not.toBeInTheDocument();
	});

	it('does not show for a Closed Pool with no Bets (55.3)', async () => {
		const screen = await render(EmptyPoolWarning, {
			isCreator: true,
			status: 'CLOSED',
			betCount: 0
		});

		await expect.element(screen.getByRole('status')).not.toBeInTheDocument();
	});
});
