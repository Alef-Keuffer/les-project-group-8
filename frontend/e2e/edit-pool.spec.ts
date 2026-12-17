import { expect, test } from './ac-tags.ts';
import type { Browser, Locator, Page } from '@playwright/test';
import { waitForHydration } from './account.ts';
import { addBet, betCard, closePool, createPool, openManagePool, join, pickOutcome, WINNER } from './pool.ts';
import { logInAsNewUser } from './seed.ts';

// US49: Edit a Pool's name, description and Listed, and approve all Join requests.
test.use({ timezoneId: 'Asia/Kolkata' });

const CREATED_DEADLINE = 'Deadline 15 Jun 2030, 12:30';
const UNLISTED_NOTE = 'This pool is unlisted. Only its members can see its bets and leaderboard.';

async function person(browser: Browser): Promise<{ page: Page; name: string; email: string }> {
	const page = await (await browser.newContext()).newPage();
	return { page, ...(await logInAsNewUser(page)) };
}

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

/** Signs up the Creator on `page` and leaves it on their new Pool. */
async function creatorsPool(
	page: Page,
	{ listed = true, description = 'Original description.' }: { listed?: boolean; description?: string } = {}
): Promise<{ path: string; name: string }> {
	await logInAsNewUser(page);
	const name = `Derby ${crypto.randomUUID().slice(0, 8)}`;
	const path = await createPool(page, name, description, { listed });
	return { path, name };
}

const manage = (page: Page) => page.getByRole('region', { name: 'Manage pool' });
const membership = (page: Page) => page.getByRole('region', { name: 'Membership' });
const requestsPanel = (page: Page) => page.getByRole('region', { name: 'Join requests' });
const exploreList = (page: Page) => page.getByRole('region', { name: 'Pools list' });

async function savePoolDetails(
	page: Page,
	{ name, description, listed }: { name: string; description: string; listed: boolean },
	{ closed = false }: { closed?: boolean } = {}
): Promise<void> {
	await openManagePool(page);
	await manage(page).getByRole('button', { name: 'Edit pool' }).click();
	if (closed) {
		await expect(manage(page).getByLabel('Deadline')).toHaveCount(0);
		await expect(manage(page).getByText('A closed pool never reopens.', { exact: true })).toBeVisible();
	}
	await manage(page).getByLabel('Name').fill(name);
	await manage(page).getByLabel('Description (optional)').fill(description);
	await manage(page).getByLabel('Listed').setChecked(listed);
	await manage(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(manage(page).getByRole('status')).toHaveText('Changes saved.');
}

async function askToJoin(page: Page, path: string): Promise<void> {
	await open(page, path);
	await membership(page).getByRole('button', { name: 'Request to join' }).click();
	await expect(membership(page).getByText('Your request to join is pending.')).toBeVisible();
}

async function postAction(
	page: Page,
	action: string,
	fields: Record<string, string> = {}
): Promise<{ type: string; status?: number; data?: string }> {
	return page.evaluate(
		({ actionName, payload }) => {
			const body = new FormData();
			for (const [key, value] of Object.entries(payload)) {
				body.set(key, value);
			}
			return fetch(`?/${actionName}`, {
				method: 'POST',
				body,
				headers: { 'x-sveltekit-action': 'true' }
			}).then((response) => response.json() as Promise<{ type: string; status?: number; data?: string }>);
		},
		{ actionName: action, payload: fields }
	);
}

async function submitInvalidPoolValues(scope: Page | Locator, submitLabel: string): Promise<void> {
	await scope.getByLabel('Name').fill('   ');
	await scope.getByRole('button', { name: submitLabel }).click();
	await expect(scope.getByRole('alert')).toHaveText('Please fix the errors below.');
	await expect(scope.getByText('Name cannot be empty.')).toBeVisible();

	const nameInput = scope.getByLabel('Name');
	const descriptionInput = scope.getByLabel('Description (optional)');
	await nameInput.evaluate((el) => el.removeAttribute('maxlength'));
	await descriptionInput.evaluate((el) => el.removeAttribute('maxlength'));
	await nameInput.fill('n'.repeat(121));
	await descriptionInput.fill('d'.repeat(501));
	await scope.getByRole('button', { name: submitLabel }).click();
	await expect(scope.getByRole('alert')).toHaveText('Please fix the errors below.');
	await expect(scope.getByText('Name must be at most 120 characters.')).toBeVisible();
	await expect(scope.getByText('Description must be at most 500 characters.')).toBeVisible();
}

test('49.1 the Creator changes name, description and Listed on an open or Closed Pool, and readers see it', { tag: '@ac:49.1' }, async ({
	page,
	browser
}) => {
	const { path } = await creatorsPool(page, { listed: true });
	await addBet(page, WINNER);
	const ben = await person(browser);
	await join(ben.page, path);
	const cleo = await person(browser);

	const updatedName = `Updated ${crypto.randomUUID().slice(0, 8)}`;
	await savePoolDetails(page, { name: updatedName, description: 'Full ninety minutes.', listed: false });
	await open(page, path);
	await expect(page.getByRole('heading', { name: updatedName, level: 1 })).toBeVisible();
	await expect(page.getByText('Full ninety minutes.')).toBeVisible();
	await expect(page.getByText(CREATED_DEADLINE, { exact: true })).toBeVisible();

	await open(ben.page, path);
	await expect(ben.page.getByRole('heading', { name: updatedName, level: 1 })).toBeVisible();
	await expect(ben.page.getByText('Full ninety minutes.')).toBeVisible();
	await expect(betCard(ben.page, WINNER.statement)).toBeVisible();

	await open(cleo.page, '/?tab=explore');
	await expect(exploreList(cleo.page).getByRole('heading', { name: updatedName, level: 2 })).toHaveCount(0);
	await open(cleo.page, path);
	await expect(cleo.page.getByRole('heading', { name: updatedName, level: 1 })).toBeVisible();
	await expect(cleo.page.getByText('Full ninety minutes.')).toBeVisible();
	await expect(cleo.page.getByText(UNLISTED_NOTE)).toBeVisible();
	await expect(cleo.page.getByRole('heading', { name: 'Bets' })).toHaveCount(0);

	await closePool(path);
	await open(page, path);
	await expect(page.getByText('Closed', { exact: true })).toBeVisible();

	const closedName = `Final ${crypto.randomUUID().slice(0, 8)}`;
	await savePoolDetails(page, { name: closedName, description: 'Final whistle.', listed: true }, { closed: true });
	await open(page, path);
	await expect(page.getByRole('heading', { name: closedName, level: 1 })).toBeVisible();
	await expect(page.getByText('Final whistle.')).toBeVisible();

	await open(ben.page, path);
	await expect(ben.page.getByRole('heading', { name: closedName, level: 1 })).toBeVisible();
	await expect(ben.page.getByText('Final whistle.')).toBeVisible();

	await open(cleo.page, '/?tab=explore');
	await expect(exploreList(cleo.page).getByRole('heading', { name: closedName, level: 2 })).toBeVisible();
	await open(cleo.page, path);
	await expect(cleo.page.getByRole('heading', { name: closedName, level: 1 })).toBeVisible();
	await expect(cleo.page.getByText('Final whistle.')).toBeVisible();
	await expect(betCard(cleo.page, WINNER.statement)).toBeVisible();
	await expect(cleo.page.getByText(UNLISTED_NOTE)).toHaveCount(0);
});

test('49.2 an invalid name or description shows the create form’s errors', { tag: '@ac:49.2' }, async ({ page }) => {
	await logInAsNewUser(page);
	await open(page, '/pools/new');
	await page.getByLabel('Deadline').fill('2030-06-15T12:30');
	await submitInvalidPoolValues(page, 'Create pool');

	const originalName = `Derby ${crypto.randomUUID().slice(0, 8)}`;
	const path = await createPool(page, originalName, 'Original description.');
	await openManagePool(page);
	await manage(page).getByRole('button', { name: 'Edit pool' }).click();
	await submitInvalidPoolValues(manage(page), 'Save changes');

	await open(page, path);
	await expect(page.getByRole('heading', { name: originalName, level: 1 })).toBeVisible();
	await expect(page.getByText('Original description.')).toBeVisible();
});

test('49.3 a non-Creator sees no Edit pool, and the API refuses them with 403', { tag: '@ac:49.3' }, async ({ page, browser }) => {
	const { path, name } = await creatorsPool(page, { listed: true });
	await addBet(page, WINNER);
	const ben = await person(browser);
	await join(ben.page, path);
	const cleo = await person(browser);
	await open(cleo.page, path);

	for (const viewer of [ben.page, cleo.page]) {
		await expect(viewer.getByRole('heading', { name, level: 1 })).toBeVisible();
		await expect(manage(viewer)).toHaveCount(0);
		await expect(viewer.getByRole('button', { name: 'Edit pool' })).toHaveCount(0);
	}

	const outcome = await postAction(ben.page, 'updatePool', {
		name: 'Hijacked',
		description: 'Nope',
		deadline: '2031-01-20T12:30:00.000Z'
	});
	expect(outcome.type).toBe('failure');
	expect(outcome.status).toBe(403);
	expect(outcome.data).toContain("Only the pool's creator can edit the pool.");

	await open(page, path);
	await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
	await expect(page.getByText('Original description.')).toBeVisible();
});

test('49.4 the Creator approves all pending Join requests at once, and each User becomes a Member', { tag: '@ac:49.4' }, async ({
	page,
	browser
}) => {
	const { path } = await creatorsPool(page, { listed: true });
	await addBet(page, WINNER);
	const ben = await person(browser);
	const cleo = await person(browser);
	await askToJoin(ben.page, path);
	await askToJoin(cleo.page, path);

	await open(page, path);
	await page.getByRole('link', { name: 'Members, 2 pending join requests', exact: true }).click();
	await page.waitForURL(`${path}/members`);
	await expect(requestsPanel(page).getByRole('listitem')).toHaveCount(2);

	const approveAll = requestsPanel(page).getByRole('button', { name: 'Approve all' });
	await expect(approveAll).toBeEnabled();
	await approveAll.click();

	await expect(requestsPanel(page).getByText('No pending requests.')).toBeVisible();
	await expect(approveAll).toHaveCount(0);

	const members = page.getByRole('region', { name: 'Current members' });
	await expect(members.getByRole('listitem')).toHaveCount(3);
	await expect(members).toContainText(ben.name);
	await expect(members).toContainText(cleo.name);

	for (const member of [ben.page, cleo.page]) {
		await open(member, path);
		await expect(membership(member).getByText('You are a member of this pool.')).toBeVisible();
		await pickOutcome(member, WINNER.statement, 'Home');
	}
});

test('49.5 after the lock, Approve all is disabled and the API refuses it with 409', { tag: '@ac:49.5' }, async ({ page, browser }) => {
	const { path } = await creatorsPool(page, { listed: true });
	const ben = await person(browser);
	await askToJoin(ben.page, path);

	await open(page, `${path}/members`);
	await expect(requestsPanel(page).getByRole('button', { name: 'Approve all' })).toBeEnabled();

	await closePool(path);
	await requestsPanel(page).getByRole('button', { name: 'Approve all' }).click();
	await expect(requestsPanel(page).getByRole('alert')).toHaveText('Join requests are closed for this pool.');
	await expect(requestsPanel(page).getByRole('button', { name: 'Approve all' })).toBeDisabled();
	await expect(
		requestsPanel(page).getByText('The deadline has passed, so requests can no longer be approved.')
	).toBeVisible();

	await open(page, `${path}/members`);
	await expect(requestsPanel(page).getByRole('button', { name: 'Approve all' })).toBeDisabled();
	const outcome = await postAction(page, 'approveAll');
	expect(outcome.type).toBe('failure');
	expect(outcome.status).toBe(409);
	expect(outcome.data).toContain('Join requests are closed for this pool.');
	await expect(requestsPanel(page).getByRole('listitem').filter({ hasText: ben.name })).toBeVisible();

	await open(ben.page, path);
	await expect(membership(ben.page).getByText('Your request to join is pending.')).toBeVisible();
});
