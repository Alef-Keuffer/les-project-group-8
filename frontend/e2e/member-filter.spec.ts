import { expect, test } from './ac-tags.ts';
import type { Page } from '@playwright/test';
import { logIn, waitForHydration } from './account.ts';
import { seedMember, seedPool, seedUser } from './seed.ts';

// US42: Filter Pools by Member. Every test shares one database, so each uses a unique suffix.

const suffix = () => crypto.randomUUID().slice(0, 8);
const DAY_MS = 86_400_000;

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true, level: 2 });

async function open(page: Page, path = '/'): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

async function logInAs(page: Page, email: string): Promise<void> {
	await page.goto('/login');
	await waitForHydration(page);
	await logIn(page, email);
	await page.waitForURL('/');
	await waitForHydration(page);
}

async function choose(
	page: Page,
	field: 'Created by' | 'Member',
	query: string,
	userName: string
): Promise<void> {
	await page.getByRole('combobox', { name: field }).click();
	const dialog = page.getByRole('dialog', { name: `${field} options` });
	await expect(dialog).toBeVisible();
	await dialog.getByRole('searchbox').fill(query);
	await dialog.getByRole('checkbox', { name: userName, exact: true }).click();
}

/** The shortest id prefix of at least 4 characters that tells same-name Users apart. */
function shortestTag(id: string, otherIds: string[]): string {
	const target = id.toLowerCase();
	const others = otherIds.map((other) => other.toLowerCase());
	for (let length = 4; length <= target.length; length += 1) {
		const prefix = target.slice(0, length);
		if (!others.some((other) => other.slice(0, length) === prefix)) return prefix;
	}
	return target;
}

test('42.1 2+ characters in Member offer the same id-tagged User suggestions as Created by', { tag: '@ac:42.1' }, async ({
	page
}) => {
	const tag = suffix();
	const sharedName = `alef ${tag}`;
	const uniqueName = `other ${tag}`;
	const [first, second] = await Promise.all([seedUser(sharedName), seedUser(sharedName)]);
	await seedUser(uniqueName);
	await open(page);

	await page.getByRole('combobox', { name: 'Created by' }).click();
	const createdDialog = page.getByRole('dialog', { name: 'Created by options' });
	await createdDialog.getByRole('searchbox').fill(tag);
	await expect(createdDialog.getByRole('checkbox')).toHaveCount(3);
	const createdLabels = await createdDialog.locator('li label span').allTextContents();
	await page.keyboard.press('Escape');

	await page.getByRole('combobox', { name: 'Member' }).click();
	const memberDialog = page.getByRole('dialog', { name: 'Member options' });
	await memberDialog.getByRole('searchbox').fill(tag);
	await expect(memberDialog.getByRole('checkbox')).toHaveCount(3);
	const memberLabels = await memberDialog.locator('li label span').allTextContents();

	expect(memberLabels).toEqual(createdLabels);
	const firstTag = shortestTag(first.id, [second.id]);
	const secondTag = shortestTag(second.id, [first.id]);
	await expect(
		memberDialog.getByRole('checkbox', { name: `${sharedName} #${firstTag}`, exact: true })
	).toBeVisible();
	await expect(
		memberDialog.getByRole('checkbox', { name: `${sharedName} #${secondTag}`, exact: true })
	).toBeVisible();
	await expect(memberDialog.getByRole('checkbox', { name: uniqueName, exact: true })).toBeVisible();
});

test('42.2 picking a User reloads only the Pools that User is a Member of, combined with the other controls', { tag: '@ac:42.2' }, async ({
	page
}) => {
	const tag = suffix();
	const [viewer, ana, ben, carla] = await Promise.all([
		seedUser(`Viewer ${tag}`),
		seedUser(`Ana ${tag}`),
		seedUser(`Ben ${tag}`),
		seedUser(`Carla ${tag}`)
	]);
	const anaOpen = `Ana open ${tag}`;
	const anaClosed = `Ana closed ${tag}`;
	const benOwn = `Ben own ${tag}`;
	const carlaOpen = `Carla open ${tag}`;
	const [anaOpenId, anaClosedId, benOwnId, carlaOpenId] = await Promise.all([
		seedPool(ana.id, { name: anaOpen, listed: true, deadlineInMs: DAY_MS }),
		seedPool(ana.id, { name: anaClosed, listed: true, deadlineInMs: -DAY_MS }),
		seedPool(ben.id, { name: benOwn, listed: true, deadlineInMs: DAY_MS }),
		seedPool(carla.id, { name: carlaOpen, listed: true, deadlineInMs: DAY_MS })
	]);
	await Promise.all([
		seedMember(anaOpenId, ben.id),
		seedMember(anaOpenId, viewer.id),
		seedMember(anaClosedId, ben.id),
		seedMember(anaClosedId, viewer.id),
		seedMember(benOwnId, viewer.id),
		seedMember(carlaOpenId, viewer.id)
	]);

	await logInAs(page, viewer.email);
	await expect(heading(page, anaOpen)).toBeVisible();
	await expect(heading(page, carlaOpen)).toBeVisible();

	await choose(page, 'Member', `Ben ${tag}`, ben.name);
	await page.waitForURL((url) => url.searchParams.get('member') === ben.id);
	await expect(heading(page, anaOpen)).toBeVisible();
	await expect(heading(page, anaClosed)).toBeVisible();
	await expect(heading(page, benOwn)).toBeVisible();
	await expect(heading(page, carlaOpen)).toHaveCount(0);
	await expect(page.getByRole('combobox', { name: 'Member' })).toHaveText(ben.name);

	await choose(page, 'Created by', `Ana ${tag}`, ana.name);
	await page.waitForURL((url) => url.searchParams.get('creator') === ana.id);
	await expect(heading(page, anaOpen)).toBeVisible();
	await expect(heading(page, anaClosed)).toBeVisible();
	await expect(heading(page, benOwn)).toHaveCount(0);

	await page.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: 'Closed', exact: true }).click();
	await expect(heading(page, anaClosed)).toBeVisible();
	await expect(heading(page, anaOpen)).toHaveCount(0);

	await page.reload();
	await waitForHydration(page);
	await expect(heading(page, anaClosed)).toBeVisible();
	expect(new URL(page.url()).searchParams.get('member')).toBe(ben.id);
	expect(new URL(page.url()).searchParams.get('creator')).toBe(ana.id);
	expect(await page.getByRole('combobox', { name: 'Member' }).textContent()).toBe(ben.name);
	expect(await page.getByRole('combobox', { name: 'Created by' }).textContent()).toBe(ana.name);

	await page.getByRole('button', { name: 'Clear Member filter' }).click();
	await page.waitForURL((url) => !url.searchParams.has('member'));
	await expect(heading(page, anaClosed)).toBeVisible();
	await expect(heading(page, anaOpen)).toHaveCount(0);

	await page.getByRole('button', { name: 'Clear Created by filter' }).click();
	await page.waitForURL((url) => !url.searchParams.has('creator'));
	await page.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: 'All', exact: true }).click();
	await expect(heading(page, benOwn)).toBeVisible();
	await expect(heading(page, carlaOpen)).toBeVisible();
});

test('42.3 an unlisted Pool that User is a Member of is not in the results when I am not a Member', { tag: '@ac:42.3' }, async ({
	page,
	browser
}) => {
	const tag = suffix();
	const [viewer, ben, carla] = await Promise.all([
		seedUser(`Viewer ${tag}`),
		seedUser(`Ben ${tag}`),
		seedUser(`Carla ${tag}`)
	]);
	const benListed = `Ben listed ${tag}`;
	const benUnlisted = `Ben secret ${tag}`;
	const carlaListed = `Carla listed ${tag}`;
	await Promise.all([
		seedPool(ben.id, { name: benListed, listed: true, deadlineInMs: DAY_MS }),
		seedPool(ben.id, { name: benUnlisted, listed: false, deadlineInMs: DAY_MS }),
		seedPool(carla.id, { name: carlaListed, listed: true, deadlineInMs: DAY_MS })
	]);

	// A guest on Explore filters by Ben: only his listed Pool appears.
	const guestContext = await browser.newContext();
	const guest = await guestContext.newPage();
	await open(guest);
	await expect(heading(guest, benListed)).toBeVisible();
	await expect(heading(guest, benUnlisted)).toHaveCount(0);
	await choose(guest, 'Member', `Ben ${tag}`, ben.name);
	await guest.waitForURL((url) => url.searchParams.get('member') === ben.id);
	await expect(heading(guest, benListed)).toBeVisible();
	await expect(heading(guest, benUnlisted)).toHaveCount(0);
	await expect(heading(guest, carlaListed)).toHaveCount(0);
	await guestContext.close();

	// A logged-in viewer who is not a Member gets the same result on Explore, and it survives a reload.
	await logInAs(page, viewer.email);
	await open(page, '/?tab=explore');
	await expect(heading(page, benListed)).toBeVisible();
	await expect(heading(page, carlaListed)).toBeVisible();
	await expect(heading(page, benUnlisted)).toHaveCount(0);
	await choose(page, 'Member', `Ben ${tag}`, ben.name);
	await page.waitForURL((url) => url.searchParams.get('member') === ben.id);
	await expect(heading(page, benListed)).toBeVisible();
	await expect(heading(page, benUnlisted)).toHaveCount(0);
	await expect(heading(page, carlaListed)).toHaveCount(0);

	await page.reload();
	await waitForHydration(page);
	await expect(heading(page, benListed)).toBeVisible();
	await expect(heading(page, benUnlisted)).toHaveCount(0);

	await page.getByRole('button', { name: 'Clear Member filter' }).click();
	await page.waitForURL((url) => !url.searchParams.has('member'));
	await expect(heading(page, benListed)).toBeVisible();
	await expect(heading(page, carlaListed)).toBeVisible();
	await expect(heading(page, benUnlisted)).toHaveCount(0);
});
