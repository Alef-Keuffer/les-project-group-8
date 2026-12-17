import { expect, test } from './ac-tags.ts';
import type { Browser, Page } from '@playwright/test';
import { editSession, PASSWORD, signUp, waitForHydration } from './account.ts';
import { emailCount, linkInEmail } from './mail.ts';

const NEW_PASSWORD = 'new-password-456';
const SENT = 'If an Account exists for that address, we sent a link.';

const logOutButton = (page: Page) => page.getByRole('banner').getByRole('button', { name: 'Log out' });

/** Asks for a reset link for `email` on the forgot-password page and returns the emailed link. */
async function requestReset(page: Page, email: string): Promise<string> {
	const before = await emailCount(email);
	await page.goto('/forgot-password');
	await waitForHydration(page);
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Send reset link' }).click();
	await expect(page.getByText(SENT)).toBeVisible();
	return linkInEmail(email, before);
}

/** A signed-up Account whose browser is logged out again, as someone who forgot the password. */
async function forgetfulAccount(page: Page) {
	const account = await signUp(page);
	await logOutButton(page).click();
	await expect(logOutButton(page)).toBeHidden();
	return account;
}

/** Logs in with `password` in a fresh browser, and says whether it worked. */
async function canLogIn(browser: Browser, email: string, password: string): Promise<boolean> {
	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto('/login');
	await waitForHydration(page);
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Log in' }).click();
	const outcome = await Promise.race([
		page.waitForURL('/').then(() => true),
		page.getByText('Incorrect email or password.').waitFor().then(() => false)
	]);
	await context.close();
	return outcome;
}

async function openResetLink(page: Page, link: string): Promise<void> {
	await page.goto(link);
	await waitForHydration(page);
	await page.getByRole('button', { name: 'Continue to reset your password' }).click();
}

async function choosePassword(page: Page, password: string): Promise<void> {
	await waitForHydration(page);
	await page.getByLabel('New password').fill(password);
	await page.getByRole('button', { name: 'Save new password' }).click();
}

test('57.1 "Forgot password?" on the login page asks for an email', { tag: '@ac:57.1' }, async ({ page }) => {
	await page.goto('/login');
	await page.getByRole('link', { name: 'Forgot password?' }).click();
	await expect(page).toHaveURL('/forgot-password');
	await expect(page.getByLabel('Email')).toBeVisible();
});

test('57.2 any address gets the same answer', { tag: '@ac:57.2' }, async ({ page }) => {
	const { email } = await forgetfulAccount(page);
	for (const address of [email, 'nobody-here@example.test']) {
		await page.goto('/forgot-password');
		await waitForHydration(page);
		await page.getByLabel('Email').fill(address);
		await page.getByRole('button', { name: 'Send reset link' }).click();
		await expect(page.getByText(SENT)).toBeVisible();
	}
});

test('57.3 the emailed link, opened on another device, lands on "Choose a new password", logged in', { tag: '@ac:57.3' }, async ({
	page,
	browser
}) => {
	const { email, name } = await forgetfulAccount(page);
	const link = await requestReset(page, email);

	const phone = await (await browser.newContext()).newPage();
	await openResetLink(phone, link);
	await expect(phone).toHaveURL('/reset-password');
	await expect(phone.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
	await expect(phone.getByLabel('New password')).toBeVisible();
	await expect(phone.getByRole('banner').getByText(name, { exact: true })).toBeVisible();
});

test('57.4 a saved password works, the old one does not, and other sessions are logged out', { tag: '@ac:57.4' }, async ({
	page,
	browser
}) => {
	const { email } = await forgetfulAccount(page);
	// Still logged in on another device.
	const laptop = await browser.newContext();
	const other = await laptop.newPage();
	await other.goto('/login');
	await waitForHydration(other);
	await other.getByLabel('Email').fill(email);
	await other.getByLabel('Password', { exact: true }).fill(PASSWORD);
	await other.getByRole('button', { name: 'Log in' }).click();
	await expect(logOutButton(other)).toBeVisible();

	await openResetLink(page, await requestReset(page, email));
	await expect(page).toHaveURL('/reset-password');
	await choosePassword(page, NEW_PASSWORD);

	await expect(page).toHaveURL('/');
	await expect(logOutButton(page)).toBeVisible();
	expect(await canLogIn(browser, email, NEW_PASSWORD)).toBe(true);
	expect(await canLogIn(browser, email, PASSWORD)).toBe(false);
	// The other device's access token lasts until it expires; its renewal is what fails.
	await editSession(laptop, (session) => {
		session.expires_at = Math.floor(Date.now() / 1000) - 60;
	});
	await other.reload();
	await expect(logOutButton(other)).toBeHidden();
});

test('57.5 a password under 6 characters is refused and nothing changes', { tag: '@ac:57.5' }, async ({ page, browser }) => {
	const { email } = await forgetfulAccount(page);
	await openResetLink(page, await requestReset(page, email));
	await expect(page).toHaveURL('/reset-password');
	// Past the field's own minlength check, so the server's message shows.
	await page.getByLabel('New password').evaluate((input) => input.removeAttribute('minlength'));
	await choosePassword(page, '12345');

	await expect(page.getByText('Password must be at least 6 characters.')).toBeVisible();
	expect(await canLogIn(browser, email, PASSWORD)).toBe(true);
});

test('57.6 a link already used shows the expired message and a way to ask again', { tag: '@ac:57.6' }, async ({ page, browser }) => {
	const { email } = await forgetfulAccount(page);
	const link = await requestReset(page, email);
	await openResetLink(page, link);
	await expect(page).toHaveURL('/reset-password');

	const again = await (await browser.newContext()).newPage();
	await openResetLink(again, link);
	await expect(again.getByRole('heading', { name: 'This link has expired or was already used' })).toBeVisible();
	await again.getByRole('link', { name: 'Request a new reset link' }).click();
	await expect(again).toHaveURL('/forgot-password');
});

test('57.7 leaving without saving keeps the person logged in and the password unchanged', { tag: '@ac:57.7' }, async ({
	page,
	browser
}) => {
	const { email } = await forgetfulAccount(page);
	await openResetLink(page, await requestReset(page, email));
	await expect(page).toHaveURL('/reset-password');
	await page.getByRole('link', { name: 'Cancel' }).click();

	await expect(page).toHaveURL('/');
	await expect(logOutButton(page)).toBeVisible();
	expect(await canLogIn(browser, email, PASSWORD)).toBe(true);
});

test('57.8 without a reset link there is no form', { tag: '@ac:57.8' }, async ({ page }) => {
	await page.goto('/reset-password');
	await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
	await expect(page.getByLabel('New password')).toBeHidden();

	await signUp(page); // logged in the ordinary way
	await page.goto('/reset-password');
	await expect(page.getByText('You can only choose a new password by opening a reset link')).toBeVisible();
	await expect(page.getByLabel('New password')).toBeHidden();
});
