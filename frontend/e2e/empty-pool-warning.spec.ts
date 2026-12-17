import { expect, test } from './ac-tags.ts';
import type { Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import { addBet, closePool, createPool, join, WINNER } from './pool.ts';
import { logInAsNewUser } from './seed.ts';

// US55: Warn about a Pool with no Bets.
const WARNING_TEXT = 'This pool has no bets yet. Add a bet before sharing it.';

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

const warningBanner = (page: Page) => page.getByRole('status').filter({ hasText: WARNING_TEXT });

test('55.1 an open Pool with no Bets shows its Creator a warning banner without blocking actions', { tag: '@ac:55.1' }, async ({
	page,
	browser
}) => {
	await logInAsNewUser(page);
	const name = `Derby ${crypto.randomUUID().slice(0, 8)}`;
	const path = await createPool(page, name, 'Match picks.', { listed: true });

	await open(page, path);
	await expect(warningBanner(page)).toBeVisible();
	await expect(warningBanner(page).getByRole('link', { name: 'Add a bet' })).toHaveAttribute(
		'href',
		'#add-bet-heading'
	);

	// Nothing is blocked: the Creator can still manage the Pool, and others can still join it.
	await expect(page.getByRole('link', { name: 'Manage pool' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Add bet' })).toBeEnabled();

	const otherContext = await browser.newContext();
	const other = await otherContext.newPage();
	await logInAsNewUser(other);
	await open(other, path);
	await other.getByRole('region', { name: 'Membership' }).getByRole('button', { name: 'Request to join' }).click();
	await expect(other.getByText('Your request to join is pending.')).toBeVisible();
	await otherContext.close();
});

test('55.2 adding a Bet removes the warning banner', { tag: '@ac:55.2' }, async ({ page }) => {
	await logInAsNewUser(page);
	const name = `Derby ${crypto.randomUUID().slice(0, 8)}`;
	const path = await createPool(page, name, 'Match picks.');

	await open(page, path);
	await expect(warningBanner(page)).toBeVisible();

	await addBet(page, WINNER);
	await expect(warningBanner(page)).toHaveCount(0);

	await open(page, path);
	await expect(warningBanner(page)).toHaveCount(0);
});

test('55.3 a Pool the viewer did not create, or a Closed Pool, shows no warning banner', { tag: '@ac:55.3' }, async ({
	page,
	browser
}) => {
	await logInAsNewUser(page);
	const name = `Derby ${crypto.randomUUID().slice(0, 8)}`;
	const path = await createPool(page, name, 'Match picks.', { listed: true });

	// Signed-out viewer sees no banner.
	const anonContext = await browser.newContext();
	const anon = await anonContext.newPage();
	await open(anon, path);
	await expect(anon.getByRole('heading', { name, level: 1 })).toBeVisible();
	await expect(warningBanner(anon)).toHaveCount(0);
	await anonContext.close();

	// Another signed-in User (non-Member, then Member) sees no banner.
	const otherContext = await browser.newContext();
	const other = await otherContext.newPage();
	await logInAsNewUser(other);
	await open(other, path);
	await expect(other.getByRole('heading', { name, level: 1 })).toBeVisible();
	await expect(warningBanner(other)).toHaveCount(0);
	await join(other, path);
	await expect(other.getByText('You are a member of this pool.')).toBeVisible();
	await expect(warningBanner(other)).toHaveCount(0);
	await otherContext.close();

	// Once the Pool is Closed, even the Creator sees no banner.
	await closePool(path);
	await open(page, path);
	await expect(page.getByText('Closed', { exact: true })).toBeVisible();
	await expect(warningBanner(page)).toHaveCount(0);
});
