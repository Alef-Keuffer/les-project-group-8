import { expect, type BrowserContext, type Page } from '@playwright/test';
import {
	combineChunks,
	createChunks,
	stringFromBase64URL,
	stringToBase64URL
} from '@supabase/ssr';
import type { Session } from '@supabase/supabase-js';

export const PASSWORD = 'password123';

/**
 * Hydration resets fields filled before it, so a form filled too early posts nothing.
 * The root layout marks `<html>` once per document, so after a client-side navigation this
 * returns at once: wait for the new page's URL or content instead.
 */
export async function waitForHydration(page: Page): Promise<void> {
	// timeout 0: bounded by the test timeout, as before, but failing with this message.
	await expect(page.locator('html[data-hydrated="true"]'), 'page never hydrated').toBeAttached({ timeout: 0 });
}

/** A fresh, unique email and name for an e2e Account. */
export function newAccount(): { email: string; name: string } {
	const id = crypto.randomUUID().slice(0, 8);
	return { email: `e2e-${id}@example.test`, name: `E2E ${id}` };
}

/** Signs up an Account (a fresh one by default) through the form; it waits, unconfirmed, on "Check your inbox". */
export async function signUp(page: Page, account = newAccount()): Promise<{ email: string; name: string }> {
	await page.goto('/signup');
	await waitForHydration(page);
	await page.getByLabel('Email').fill(account.email);
	await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
	await page.getByLabel('Name').fill(account.name);
	await page.getByRole('button', { name: 'Sign up' }).click();
	await expect(page.getByText('Check your inbox')).toBeVisible();
	return account;
}

/** Fills and submits the login form on the page the browser is on. */
export async function logIn(page: Page, email: string): Promise<void> {
	await waitForHydration(page);
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
	await page.getByRole('button', { name: 'Log in' }).click();
}

/**
 * Rewrites the Supabase session in the browser's cookies, as @supabase/ssr stores it:
 * `sb-<ref>-auth-token`, base64url with a `base64-` prefix, split into `.0`, `.1`… chunks.
 */
export async function editSession(
	context: BrowserContext,
	edit: (session: Session) => void
): Promise<void> {
	const cookies = (await context.cookies()).filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name));
	const key = cookies[0]?.name.replace(/\.\d+$/, '');
	if (!key) throw new Error('No session cookie: is the browser logged in?');

	const stored = await combineChunks(key, (name) => cookies.find((c) => c.name === name)?.value);
	const session: Session = JSON.parse(stringFromBase64URL(stored!.slice('base64-'.length)));
	edit(session);

	const template = cookies[0];
	await context.clearCookies({ name: new RegExp(`^${key}`) });
	await context.addCookies(
		createChunks(key, 'base64-' + stringToBase64URL(JSON.stringify(session))).map((chunk) => ({
			...template,
			...chunk
		}))
	);
}
