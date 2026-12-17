import { expect, test } from './ac-tags.ts';
import type { Browser, Page } from '@playwright/test';
import { logIn, signUp } from './account.ts';
import { emailCount, linkInEmail } from './mail.ts';
import { seedUser } from './seed.ts';

const CHECK_INBOX = 'Check your inbox (if you already have an Account, log in or reset your password)';

const header = (page: Page) => page.getByRole('banner');
const resendButton = (page: Page) => page.getByRole('button', { name: 'Resend email' });

/** Supabase sends an address at most one email per `max_frequency` (1 s in supabase/config.toml). */
const waitOutEmailInterval = (page: Page) => page.waitForTimeout(1_100);

/** Opens an emailed confirmation link in a fresh browser, as on another device, and confirms. */
async function confirmIn(browser: Browser, link: string): Promise<Page> {
	const page = await (await browser.newContext()).newPage();
	await page.goto(link);
	await page.getByRole('button', { name: 'Confirm my email' }).click();
	return page;
}

test('58.1 signing up asks me to check my inbox, without logging in', { tag: '@ac:58.1' }, async ({ page }) => {
	await signUp(page);

	await expect(page.getByText(CHECK_INBOX)).toBeVisible();
	await expect(resendButton(page)).toBeVisible();
	await expect(header(page).getByRole('button', { name: 'Log out' })).toBeHidden();
});

test('58.2 signing up with a used email shows the same page and creates nothing', { tag: '@ac:58.2' }, async ({ page }) => {
	const existing = await seedUser();

	await signUp(page, { email: existing.email, name: 'Someone Else' });
	await expect(page.getByText(CHECK_INBOX)).toBeVisible();

	await page.goto('/login');
	await logIn(page, existing.email);
	await page.waitForURL('/');
	await expect(header(page).getByText(existing.name, { exact: true })).toBeVisible();
});

test('5.1, 58.3 the emailed link confirms my Account and logs me in, on any device', { tag: ['@ac:5.1', '@ac:58.3'] }, async ({ page, browser }) => {
	const account = await signUp(page);

	const other = await confirmIn(browser, await linkInEmail(account.email));

	await other.waitForURL('/');
	await expect(header(other).getByText(account.name, { exact: true })).toBeVisible();
});

test('58.4 logging in before confirming asks me to confirm first', { tag: '@ac:58.4' }, async ({ page }) => {
	const account = await signUp(page);

	await page.goto('/login');
	await logIn(page, account.email);

	await expect(page.getByText('Confirm your email first.')).toBeVisible();
	await expect(resendButton(page)).toBeVisible();
	await expect(header(page).getByRole('button', { name: 'Log out' })).toBeHidden();
});

test('58.5 "Resend email" sends a new confirmation, from sign-up and from login', { tag: '@ac:58.5' }, async ({ page }) => {
	const account = await signUp(page);
	await expect.poll(() => emailCount(account.email)).toBe(1);

	await waitOutEmailInterval(page);
	await resendButton(page).click();
	await expect(page.getByText('We sent a new email.')).toBeVisible();
	await expect.poll(() => emailCount(account.email)).toBe(2);

	await page.goto('/login');
	await logIn(page, account.email);
	await waitOutEmailInterval(page);
	await resendButton(page).click();
	await expect(page.getByText('We sent a new email.')).toBeVisible();
	await expect.poll(() => emailCount(account.email)).toBe(3);
});

test('58.6 a used confirmation link says it expired and links to log in', { tag: '@ac:58.6' }, async ({ page, browser }) => {
	const account = await signUp(page);
	const link = await linkInEmail(account.email);
	await (await confirmIn(browser, link)).waitForURL('/');

	const again = await confirmIn(browser, link);

	await expect(again.getByRole('heading', { name: 'This link has expired or was already used' })).toBeVisible();
	await again.getByRole('link', { name: 'Go to log in' }).click();
	await expect(again).toHaveURL('/login');
});

test('58.7 an Account made before confirmation logs in as before', { tag: '@ac:58.7' }, async ({ page }) => {
	const existing = await seedUser(); // already confirmed, as the Accounts from before the switch

	await page.goto('/login');
	await logIn(page, existing.email);

	await page.waitForURL('/');
	await expect(header(page).getByText(existing.name, { exact: true })).toBeVisible();
});
