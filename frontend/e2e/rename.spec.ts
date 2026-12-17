import { expect, test } from './ac-tags.ts';
import type { Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import { logInAsNewUser } from './seed.ts';

/** Creates a Pool through the form and returns its detail page's path. */
async function createPool(page: Page): Promise<string> {
	const name = `Pool ${crypto.randomUUID().slice(0, 8)}`;
	await page.goto('/pools/new');
	await waitForHydration(page);
	await page.getByLabel('Name').fill(name);
	await page.getByLabel('Deadline').fill('2030-06-15T12:30');
	await page.getByRole('button', { name: 'Create pool' }).click();
	await page.waitForURL(/\/pools\/[^/?]+\?created/);
	return new URL(page.url()).pathname;
}

test('30.1, 30.4 a User renames themselves and the header and pools show the new name', { tag: ['@ac:30.1', '@ac:30.4'] }, async ({
	page,
	browser
}) => {
	const { name } = await logInAsNewUser(page);
	const poolPath = await createPool(page);

	// The name in the header opens the User's Record, which links to the account page (US34).
	const header = page.getByRole('banner');
	await header.getByRole('link', { name, exact: true }).click();
	await page.getByRole('link', { name: 'Edit account' }).click();
	await expect(page.getByRole('heading', { name: 'Your account' })).toBeVisible();

	const newName = `Renamed ${crypto.randomUUID().slice(0, 8)}`;
	await page.getByLabel('Name').fill(newName);
	await page.getByRole('button', { name: 'Save name' }).click();
	// Wait for the saved name, not the URL: it is /account before the save too, and a reload that came first would cancel it.
	await expect(header.getByText(newName, { exact: true })).toBeVisible();

	await page.reload();
	await expect(header.getByText(newName, { exact: true })).toBeVisible();

	// Another visitor reloads the Pool where this User is the creator.
	const context = await browser.newContext();
	const visitor = await context.newPage();
	await visitor.goto(poolPath);
	await expect(visitor.getByText(`By ${newName}`, { exact: true })).toBeVisible();
	await context.close();
});

test('30.3 a blank name is rejected and the saved name stays', { tag: '@ac:30.3' }, async ({ page }) => {
	const { name } = await logInAsNewUser(page);
	await page.goto('/account');
	await waitForHydration(page);

	const input = page.getByLabel('Name');
	await expect(input).toHaveValue(name);
	await input.fill('   ');
	await page.getByRole('button', { name: 'Save name' }).click();
	await expect(page.getByText('Name cannot be empty.')).toBeVisible();

	await page.reload();
	await expect(input).toHaveValue(name);
	await expect(page.getByRole('banner').getByText(name, { exact: true })).toBeVisible();
});
