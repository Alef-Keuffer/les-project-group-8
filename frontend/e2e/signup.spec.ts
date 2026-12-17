import { expect, test } from './ac-tags.ts';
import { signUp } from './account.ts';

test('1.1, 5.1 a new visitor signs up and the header shows their name', { tag: ['@ac:1.1', '@ac:5.1'] }, async ({ page }) => {
	const { name } = await signUp(page);

	await expect(page).toHaveURL('/');
	const header = page.getByRole('banner');
	await expect(header.getByRole('button', { name: 'Log out' })).toBeVisible();
	// Exact, so the test fails if the header names anyone else.
	await expect(header.getByText(name, { exact: true })).toBeVisible();
});
