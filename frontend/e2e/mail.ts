import { expect } from '@playwright/test';

// The local Supabase delivers Auth's emails to Mailpit, on `[local_smtp]`'s port in supabase/config.toml (ADR 0010).
const MAILPIT = 'http://127.0.0.1:54324';

type Summary = { ID: string; Created: string };

async function messagesTo(email: string): Promise<Summary[]> {
	const query = encodeURIComponent(`to:"${email}"`);
	const response = await fetch(`${MAILPIT}/api/v1/search?query=${query}`);
	if (!response.ok) throw new Error(`Mailpit search failed: ${response.status}`);
	return ((await response.json()) as { messages: Summary[] }).messages;
}

/**
 * The link in the newest email to `email` that arrived after `since` (a count of earlier emails),
 * waiting for it. Each Account in the tests has its own address, so nothing else lands there.
 */
export async function linkInEmail(email: string, since = 0): Promise<string> {
	let messages: Summary[] = [];
	await expect
		.poll(async () => (messages = await messagesTo(email)).length, { message: `an email to ${email}` })
		.toBeGreaterThan(since);
	const newest = messages.reduce((a, b) => (Date.parse(a.Created) > Date.parse(b.Created) ? a : b));
	const response = await fetch(`${MAILPIT}/api/v1/message/${newest.ID}`);
	const { HTML } = (await response.json()) as { HTML: string };
	const href = /href="([^"]+)"/.exec(HTML)?.[1];
	if (!href) throw new Error(`No link in the email to ${email}`);
	return href.replaceAll('&amp;', '&');
}

/** How many emails `email` has received, to tell a new one from those before it. */
export async function emailCount(email: string): Promise<number> {
	return (await messagesTo(email)).length;
}
