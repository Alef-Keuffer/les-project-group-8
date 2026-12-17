import { expect, test } from './ac-tags.ts';
import type { Locator, Page } from '@playwright/test';
import { logIn, waitForHydration } from './account.ts';
import { betCard, openManagePool } from './pool.ts';
import { logInAsNewUser, seedBet, seedPick, seedPool, seedTextBet, seedTextPick, seedUser } from './seed.ts';

// US53: Confirm before Resolution.

async function openAs(page: Page, email: string, path: string): Promise<void> {
	await page.goto('/login');
	await logIn(page, email);
	await page.waitForURL('/');
	await page.goto(path);
	await waitForHydration(page);
}

const confirmRegion = (card: Locator) => card.getByRole('region', { name: 'Confirm resolution' });

test('53.1 a closed choice Bet asks "Brazil wins. Resolve?" with Yes and Cancel, and saves nothing yet', { tag: '@ac:53.1' }, async ({
	page
}) => {
	const creator = await seedUser();
	const poolId = await seedPool(creator.id);
	await seedBet(poolId, ['Brazil', 'Argentina'], 'Who wins the final?');

	await openAs(page, creator.email, `/pools/${poolId}`);
	const card = betCard(page, 'Who wins the final?');
	await card.getByLabel('Winning outcome').selectOption({ label: 'Brazil' });
	await card.getByRole('button', { name: 'Resolve bet' }).click();

	const confirm = confirmRegion(card);
	await expect(confirm).toBeVisible();
	await expect(confirm.getByText('Brazil wins. Resolve?')).toBeVisible();
	await expect(confirm.getByRole('button', { name: 'Yes' })).toBeVisible();
	await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeVisible();
	await expect(card.getByRole('status')).toHaveCount(0);

	await page.reload();
	await waitForHydration(page);
	await expect(card.getByRole('button', { name: 'Resolve bet' })).toBeVisible();
	await expect(card.getByRole('status')).toHaveCount(0);
});

test('53.2 a closed free-text Bet with 3 correct and 2 incorrect answers asks "3 correct, 2 incorrect. Resolve?"', { tag: '@ac:53.2' }, async ({
	page
}) => {
	const [creator, u1, u2, u3, u4, u5] = await Promise.all([
		seedUser(),
		seedUser(),
		seedUser(),
		seedUser(),
		seedUser(),
		seedUser()
	]);
	const poolId = await seedPool(creator.id);
	const bet = await seedTextBet(poolId, 'Who scores first?');
	await Promise.all([
		seedTextPick(bet, u1.id, 'Silva'),
		seedTextPick(bet, u2.id, 'Silva'),
		seedTextPick(bet, u3.id, 'Silva'),
		seedTextPick(bet, u4.id, 'Costa'),
		seedTextPick(bet, u5.id, 'Dias')
	]);

	await openAs(page, creator.email, `/pools/${poolId}`);
	const card = betCard(page, 'Who scores first?');
	for (const picker of [u1, u2, u3]) {
		await card.getByRole('combobox', { name: picker.name }).selectOption('correct');
	}
	for (const picker of [u4, u5]) {
		await card.getByRole('combobox', { name: picker.name }).selectOption('incorrect');
	}
	await card.getByRole('button', { name: 'Confirm resolution' }).click();

	const confirm = confirmRegion(card);
	await expect(confirm).toBeVisible();
	await expect(confirm.getByText('3 correct, 2 incorrect. Resolve?')).toBeVisible();
	await expect(confirm.getByRole('button', { name: 'Yes' })).toBeVisible();
	await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeVisible();

	await page.reload();
	await waitForHydration(page);
	await expect(card.getByRole('button', { name: 'Confirm resolution' })).toBeVisible();
	await expect(card.getByRole('status')).toHaveCount(0);
});

test('53.3 clicking Yes on the confirm step saves the Resolution', { tag: '@ac:53.3' }, async ({ page }) => {
	const creator = await seedUser();
	const poolId = await seedPool(creator.id);
	await seedBet(poolId, ['Brazil', 'Argentina'], 'Who wins the final?');

	await openAs(page, creator.email, `/pools/${poolId}`);
	const card = betCard(page, 'Who wins the final?');
	await card.getByLabel('Winning outcome').selectOption({ label: 'Brazil' });
	await card.getByRole('button', { name: 'Resolve bet' }).click();
	await confirmRegion(card).getByRole('button', { name: 'Yes' }).click();

	await expect(card.getByText('Resolved — winning outcome: Brazil')).toBeVisible();

	await page.reload();
	await waitForHydration(page);
	await expect(card.getByText('Resolved — winning outcome: Brazil')).toBeVisible();
});

test('53.4 clicking Cancel on the confirm step returns to the unchanged control', { tag: '@ac:53.4' }, async ({ page }) => {
	const creator = await seedUser();
	const poolId = await seedPool(creator.id);
	await seedBet(poolId, ['Brazil', 'Argentina'], 'Who wins the final?');

	await openAs(page, creator.email, `/pools/${poolId}`);
	const card = betCard(page, 'Who wins the final?');
	await card.getByLabel('Winning outcome').selectOption({ label: 'Brazil' });
	await card.getByRole('button', { name: 'Resolve bet' }).click();

	const confirm = confirmRegion(card);
	await expect(confirm).toBeVisible();
	await confirm.getByRole('button', { name: 'Cancel' }).click();

	await expect(confirm).toHaveCount(0);
	await expect(card.getByRole('button', { name: 'Resolve bet' })).toBeVisible();
	await expect(card.getByLabel('Winning outcome').locator('option:checked')).toHaveText('Brazil');
	await expect(card.getByRole('status')).toHaveCount(0);
});

test('53.5 clicking "Don\'t ask again" turns the setting off and the next Resolution saves at once', { tag: '@ac:53.5' }, async ({
	page
}) => {
	const creator = await seedUser();
	const poolId = await seedPool(creator.id);
	await seedBet(poolId, ['Brazil', 'Argentina'], 'Who wins the final?');
	await seedBet(poolId, ['France', 'Spain'], 'Who finishes third?');

	await openAs(page, creator.email, `/pools/${poolId}`);
	const finalCard = betCard(page, 'Who wins the final?');
	await finalCard.getByLabel('Winning outcome').selectOption({ label: 'Brazil' });
	await finalCard.getByRole('button', { name: 'Resolve bet' }).click();

	const confirm = confirmRegion(finalCard);
	await expect(confirm).toBeVisible();
	await confirm.getByRole('button', { name: "Don't ask again" }).click();

	await expect(confirm).toHaveCount(0);
	await expect(finalCard.getByRole('status')).toHaveCount(0);

	await finalCard.getByRole('button', { name: 'Resolve bet' }).click();
	await expect(finalCard.getByText('Resolved — winning outcome: Brazil')).toBeVisible();

	const thirdCard = betCard(page, 'Who finishes third?');
	await thirdCard.getByLabel('Winning outcome').selectOption({ label: 'France' });
	await thirdCard.getByRole('button', { name: 'Resolve bet' }).click();
	await expect(thirdCard.getByText('Resolved — winning outcome: France')).toBeVisible();

	await page.goto('/account');
	await waitForHydration(page);
	await expect(page.getByLabel('Ask before resolving a Bet')).not.toBeChecked();
});

test('53.6 the Account page starts with "Ask before resolving a Bet" on and saves toggles', { tag: '@ac:53.6' }, async ({ page }) => {
	await logInAsNewUser(page);
	await page.goto('/account');
	await waitForHydration(page);

	const checkbox = page.getByLabel('Ask before resolving a Bet');
	await expect(checkbox).toBeChecked();

	await checkbox.uncheck();
	await expect(page.getByRole('status')).toHaveText('Saved.');

	await page.reload();
	await waitForHydration(page);
	await expect(checkbox).not.toBeChecked();

	await checkbox.check();
	await expect(page.getByRole('status')).toHaveText('Saved.');

	await page.reload();
	await waitForHydration(page);
	await expect(checkbox).toBeChecked();
});

test('53.7 with the setting off, closing picking and destructive member actions still ask for confirmation', { tag: '@ac:53.7' }, async ({
	page
}) => {
	const [creator, member] = await Promise.all([seedUser(), seedUser()]);
	const poolId = await seedPool(creator.id, { deadlineInMs: 2 * 86_400_000 });
	const bet = await seedBet(poolId, ['Brazil', 'Argentina'], 'Who wins the final?');
	await seedPick(bet, member.id, 'Brazil');

	await openAs(page, creator.email, '/account');
	await page.getByLabel('Ask before resolving a Bet').uncheck();
	await expect(page.getByRole('status')).toHaveText('Saved.');

	await page.goto(`/pools/${poolId}`);
	await waitForHydration(page);

	const manage = await openManagePool(page);
	await manage.getByRole('button', { name: 'Close picking now' }).click();

	const closeConfirm = manage.getByRole('form', { name: 'Close picking now?' });
	await expect(closeConfirm).toBeVisible();
	await expect(closeConfirm.getByRole('button', { name: 'Confirm close' })).toBeVisible();
	await expect(closeConfirm.getByRole('button', { name: 'Cancel' })).toBeVisible();
	await expect(page.getByText('Open', { exact: true })).toBeVisible();

	await closeConfirm.getByRole('button', { name: 'Cancel' }).click();
	await expect(closeConfirm).toHaveCount(0);
	await expect(page.getByText('Open', { exact: true })).toBeVisible();

	await page.goto(`/pools/${poolId}/members`);
	await waitForHydration(page);

	await page.getByRole('button', { name: `Remove ${member.name}` }).click();
	const removeConfirm = page.getByRole('form', { name: `Remove ${member.name}?` });
	await expect(removeConfirm).toBeVisible();
	await expect(removeConfirm.getByRole('button', { name: 'Confirm remove' })).toBeVisible();
	await removeConfirm.getByRole('button', { name: 'Confirm remove' }).click();
	await expect(page.getByRole('button', { name: `Remove ${member.name}` })).toHaveCount(0);

	const former = page.getByRole('region', { name: 'Former Members with Picks' });
	await former.getByRole('button', { name: `Delete ${member.name}'s picks` }).click();
	await expect(former.getByText("Delete 1 pick? This can't be undone.")).toBeVisible();
	await expect(former.getByRole('button', { name: 'Yes, delete' })).toBeVisible();
	await former.getByRole('button', { name: 'Cancel' }).click();
	await expect(former.getByRole('button', { name: `Delete ${member.name}'s picks` })).toBeVisible();
});
