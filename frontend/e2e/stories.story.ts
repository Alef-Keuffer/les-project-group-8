import { test as base, expect, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { PASSWORD, waitForHydration } from './account.ts';
import { emailCount, linkInEmail } from './mail.ts';
import { addBet, addTextBet, answerText, backToPool, betCard, closePool, createPool, GOALS, join, openManagePool, pick, pickOutcome, resolve, resolveText, SCORER, setBetTimes, WINNER, type NewBet } from './pool.ts';
import { logInAsNewUser, seedUser } from './seed.ts';

// One test per Done user story with a UI, titled `USn …`: stories.yml turns each recording
// into stories/USn.gif. Obsolete and Later stories get none. Only the page from `record()`
// is filmed; setup by other Users happens off camera, in contexts of their own.
const test = base.extend<{ record: (options?: BrowserContextOptions) => Promise<Page> }>({
	record: async ({ browser }, use, testInfo) => {
		let page: Page | undefined;
		await use(async (options) => {
			const context = await browser.newContext({ ...options, recordVideo: { dir: testInfo.outputPath('video') } });
			page = await context.newPage();
			return page;
		});
		if (!page) return;
		if (testInfo.status !== 'passed') return await page.context().close(); // a failed story stays out of the gallery
		await page.waitForTimeout(1500); // the GIF lingers on the end state before it loops
		await page.context().close();
		await page.video()!.saveAs(`stories/${testInfo.title}.webm`);
	}
});

test.use({ launchOptions: { slowMo: 150 } }); // slow enough for a viewer to follow
test.describe.configure({ timeout: 120_000 });

/** Fixed names, and emails unique to the story, since every test shares one database. */
function people() {
	const id = test.info().title.split(' ')[0].toLowerCase();
	const person = (first: string, name: string) => ({ email: `${first}.${id}@example.test`, name });
	return { ana: person('ana', 'Ana Silva'), ben: person('ben', 'Ben Costa'), cleo: person('cleo', 'Cleo Dias') };
}

/** Runs `act` as a signed-up `account` in a browser of its own, off camera. */
async function offCamera(browser: Browser, account: { email: string; name: string }, act: (page: Page) => Promise<void>) {
	const context = await browser.newContext();
	const page = await context.newPage();
	await logInAsNewUser(page, account);
	await act(page);
	await context.close();
}

/** Creates a Pool with `bets` and returns its path. */
async function poolWith(page: Page, name: string, bets: NewBet[] = [WINNER, GOALS]): Promise<string> {
	const path = await createPool(page, name, 'Saturday’s derby, before kick-off.');
	for (const bet of bets) await addBet(page, bet);
	return path;
}

/** Scrolls the Leaderboard into view, so the recording ends on it, and returns it. */
async function leaderboard(page: Page) {
	const region = page.getByRole('region', { name: 'Leaderboard' });
	await region.scrollIntoViewIfNeeded();
	return region;
}

const row = (region: Locator, name: string) =>
	region.getByRole('row').filter({ has: region.page().getByRole('rowheader', { name, exact: true }) });

// The bar of the winning Outcome in "Everyone's picks", which lists who picked it.
const winningBar = (scope: Page | Locator) =>
	scope.getByRole('region', { name: "Everyone's picks" }).getByRole('listitem').filter({ hasText: 'Winner' });

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitForHydration(page);
}

test('US1 Create an account', async ({ record }) => {
	const page = await record();
	await open(page, '/signup');
	await page.getByLabel('Email').fill(people().ana.email);
	await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
	await page.getByLabel('Name').fill(' Ana ');
	await page.getByRole('button', { name: 'Sign up' }).click();
	await expect(page.getByText('Check your inbox')).toBeVisible(); // confirmed by email since US58
});

test('US2 Create a two-option pool', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const penalties: NewBet = { statement: 'Will it go to penalties?', options: ['Yes', 'No'], presentation: 'Radio buttons' };
	await poolWith(page, 'Weekend derby', [penalties]);
	await expect(page.getByText('Open', { exact: true })).toBeVisible();
	await expect(page.getByText('By Ana Silva')).toBeVisible();
	await expect(betCard(page, penalties.statement).getByRole('radio')).toHaveCount(2);
});

test('US3 See the pools', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	await closePool(await createPool(page, 'Spring league', 'The older one, already closed.'));
	await createPool(page, 'Autumn cup', 'The newest one, still open.');
	await open(page, '/');
	const card = (name: string) => page.getByRole('article').filter({ has: page.getByRole('heading', { name }) });
	await expect(card('Spring league').getByText('Closed', { exact: true })).toBeVisible();
	await expect(card('Autumn cup').getByText('Open', { exact: true })).toBeVisible();
	// Other stories' Pools share the list, so only the order of these two is checked.
	const names = await page.getByRole('article').getByRole('heading').allTextContents();
	expect(names.indexOf('Autumn cup')).toBeLessThan(names.indexOf('Spring league'));
});

test('US5 See who I am', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	await expect(page.getByRole('banner').getByText('Ana Silva')).toBeVisible();
	await page.reload();
	await expect(page.getByRole('banner').getByText('Ana Silva')).toBeVisible();
});

test('US6 Set a deadline in my local time', async ({ record }) => {
	const page = await record({ timezoneId: 'America/New_York' });
	await logInAsNewUser(page, people().ana);
	await createPool(page, 'Weekend derby', 'Closes at 12:30 in New York.'); // 2030-06-15T12:30 local
	await expect(page.getByText('Deadline 15 Jun 2030, 12:30')).toBeVisible();
});

test('US7 Share a pool link', async ({ record, browser }) => {
	let link = '';
	await offCamera(browser, people().ana, async (page) => {
		link = await poolWith(page, 'Weekend derby');
	});
	const page = await record(); // a friend who never signed up
	const response = await page.goto('/pools/00000000-0000-0000-0000-000000000000');
	expect(response?.status()).toBe(404);
	await open(page, link);
	await expect(page.getByRole('heading', { name: 'Weekend derby' })).toBeVisible();
	await expect(page.getByText('Log in to save your pick.').first()).toBeVisible();
});

test('US8 Open a single pool', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	await poolWith(page, 'Derby day');
	await open(page, '/');
	const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Derby day' }) });
	await card.getByRole('link', { name: 'Open pool' }).click();
	await expect(page.getByRole('heading', { name: 'Derby day' })).toBeVisible();
	await expect(page.getByText('By Ana Silva')).toBeVisible();
	await expect(betCard(page, WINNER.statement).getByRole('radio')).toHaveCount(3);
});

test('US9 See a pool’s status on its page', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER]);
	await expect(page.getByText('Open', { exact: true })).toBeVisible();
	await closePool(path);
	await open(page, path);
	await expect(page.getByText('Closed', { exact: true })).toBeVisible();
	await resolve(page, WINNER.statement, 'Home');
});

test('US10 Pick an outcome', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER]);
	await pickOutcome(page, WINNER.statement, 'Home');
	await open(page, path);
	await expect(betCard(page, WINNER.statement).getByText('Saved: Home')).toBeVisible();
});

test('US11 Change my pick before the deadline', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER]);
	await pickOutcome(page, WINNER.statement, 'Home');
	await pickOutcome(page, WINNER.statement, 'Away');
	await open(page, path);
	await expect(betCard(page, WINNER.statement).getByText('Saved: Away')).toBeVisible();
});

test('US12 See my own pick', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER]);
	await expect(betCard(page, WINNER.statement).getByRole('radio',{ name: 'Home', exact: true })).toBeVisible();
	await pickOutcome(page, WINNER.statement, 'Home');
	await closePool(path);
	await open(page, path);
	await expect(betCard(page, WINNER.statement).getByText('Your pick: Home')).toBeVisible();
});

test('US13 Be refused a pick after the deadline', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER]);
	await pickOutcome(page, WINNER.statement, 'Home');
	await closePool(path); // while the page still offers the pick
	const card = betCard(page, WINNER.statement);
	await card.getByRole('radio', { name: 'Away' }).check();
	await expect(card.getByRole('alert')).toHaveText('Picks are closed for this bet.');
	await expect(card.getByText('Your pick: Home')).toBeVisible();
});

test('US15 See everyone’s picks after the deadline', async ({ record, browser }) => {
	const { ana, ben } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER]);
	await pickOutcome(page, WINNER.statement, 'Home');
	await offCamera(browser, ben, async (other) => {
		await join(other, path);
		await pickOutcome(other, WINNER.statement, 'Away');
	});
	await closePool(path);
	await open(page, path);
	const card = betCard(page, WINNER.statement);
	await expect(card.getByRole('region', { name: "Everyone's picks" }).getByRole('link')).toHaveCount(2);
	await resolve(page, WINNER.statement, 'Home');
	await expect(winningBar(card).getByRole('link', { name: ana.name })).toBeVisible();
});

test('US16 Not see others’ picks before the deadline', async ({ record, browser }) => {
	const { ana, ben } = people();
	let path = '';
	await offCamera(browser, ana, async (other) => {
		path = await poolWith(other, 'Weekend derby', [WINNER]);
		await pickOutcome(other, WINNER.statement, 'Home');
	});
	const page = await record();
	await logInAsNewUser(page, ben);
	await join(page, path);
	await pickOutcome(page, WINNER.statement, 'Away');
	await expect(page.getByRole('heading', { name: "Everyone's picks" })).toHaveCount(0);
});

test('US17 Resolve a Bet by choosing the winner', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER]);
	await pickOutcome(page, WINNER.statement, 'Home');
	await closePool(path);
	await open(page, path);
	await resolve(page, WINNER.statement, 'Home');
	await expect(winningBar(page)).toContainText('Ana Silva');
});

test('US18 Resolve only as the decider', async ({ record, browser }) => {
	const { ana, ben } = people();
	let path = '';
	await offCamera(browser, ana, async (other) => {
		path = await poolWith(other, 'Weekend derby', [WINNER]);
	});
	await closePool(path);
	const page = await record();
	await logInAsNewUser(page, ben);
	await open(page, path);
	await expect(page.getByText('Closed', { exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Resolve bet' })).toHaveCount(0);
});

test('US19 Resolve only after the deadline', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER]);
	await expect(page.getByRole('button', { name: 'Resolve bet' })).toHaveCount(0);
	await closePool(path);
	await open(page, path);
	await resolve(page, WINNER.statement, 'Home');
});

test('US20 Resolve a Bet only once', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER]);
	await closePool(path);
	await open(page, path);
	await resolve(page, WINNER.statement, 'Home');
	await open(page, path);
	await expect(page.getByText('Resolved — winning outcome: Home')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Resolve bet' })).toHaveCount(0);
});

test('US22 See my wins and losses', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const path = await poolWith(page, 'Weekend derby');
	await pick(page, 'Home', '2–3');
	await closePool(path);
	await open(page, path);
	await resolve(page, WINNER.statement, 'Home');
	await resolve(page, GOALS.statement, '0–1');
	await expect(row(await leaderboard(page), 'Ana Silva (you)').getByRole('cell')).toHaveText(['1', '1', '1']);
});

test('US23 See the correct pickers on a resolved Bet', async ({ record, browser }) => {
	const { ana, ben, cleo } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER]);
	await pickOutcome(page, WINNER.statement, 'Home');
	await offCamera(browser, ben, async (other) => {
		await join(other, path);
		await pickOutcome(other, WINNER.statement, 'Home');
	});
	await offCamera(browser, cleo, async (other) => {
		await join(other, path);
		await pickOutcome(other, WINNER.statement, 'Away');
	});
	await closePool(path);
	await open(page, path);
	await resolve(page, WINNER.statement, 'Home');
	await expect(winningBar(page).getByRole('link')).toHaveText([
		'Ana Silva',
		'Ben Costa'
	]);
});

test('US24 See another user’s record in a pool', async ({ record, browser }) => {
	const { ana, ben } = people();
	// Ana, the decider, stays logged in off camera to resolve after Ben has picked.
	const anaContext = await browser.newContext();
	const anaPage = await anaContext.newPage();
	await logInAsNewUser(anaPage, ana);
	const path = await poolWith(anaPage, 'Weekend derby');
	await pick(anaPage, 'Home', '2–3');
	const page = await record();
	await logInAsNewUser(page, ben);
	await join(page, path);
	await pick(page, 'Away', '2–3');
	await closePool(path);
	await open(anaPage, path);
	await resolve(anaPage, WINNER.statement, 'Home');
	await resolve(anaPage, GOALS.statement, '2–3');
	await anaContext.close();
	await open(page, path);
	await expect(row(await leaderboard(page), 'Ana Silva').getByRole('cell')).toHaveText(['1', '2', '0']);
	await expect(row(await leaderboard(page), 'Ben Costa (you)').getByRole('cell')).toHaveText(['2', '1', '1']);
});

test('US25 Create a pool as a group of Bets', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const path = await poolWith(page, 'Weekend derby');
	await pick(page, 'Home', '2–3');
	await open(page, path);
	await expect(betCard(page, WINNER.statement).getByText('Saved: Home')).toBeVisible();
	await expect(betCard(page, GOALS.statement).getByText('Saved: 2–3')).toBeVisible();
});

test('US26 Create a multiple-choice Bet with n options', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const scorer: NewBet = {
		statement: 'Who scores first?',
		options: ['Silva', 'Costa', 'Dias', 'Nobody'],
		presentation: 'Radio buttons'
	};
	await poolWith(page, 'Weekend derby', [scorer]);
	await expect(betCard(page, scorer.statement).getByRole('radio')).toHaveCount(4);
	await pickOutcome(page, scorer.statement, 'Dias');
});

test('US27 Display multiple choice as a dropdown', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const path = await poolWith(page, 'Weekend derby', [GOALS]);
	await open(page, path);
	const dropdown = betCard(page, GOALS.statement).getByRole('combobox', { name: 'Your pick' });
	await expect(dropdown).toHaveValue('');
	await pickOutcome(page, GOALS.statement, '4 or more');
});

test('US28 Create and answer an open-ended Bet', async ({ record, browser }) => {
	const { ana, ben } = people();
	const statement = 'Who scores first?';
	const answerAs = async (on: Page, text: string) => {
		const card = betCard(on, statement);
		await card.getByRole('textbox', { name: 'Your answer' }).fill(text);
		await card.getByRole('button', { name: /Save answer|Change answer/ }).click();
		await expect(card.getByText(`Saved: ${text}`)).toBeVisible();
	};
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await poolWith(page, 'Weekend derby', []);
	await page.getByLabel('Bet statement').fill(statement);
	await page.getByLabel('Free text').check();
	await page.getByRole('button', { name: 'Add bet' }).click();
	await answerAs(page, 'The number 9');
	await offCamera(browser, ben, async (other) => {
		await join(other, path);
		await answerAs(other, 'Nobody before half-time');
	});
	await closePool(path);
	await open(page, path);
	const answers = betCard(page, statement).getByRole('region', { name: "Everyone's answers" });
	await answers.scrollIntoViewIfNeeded();
	await expect(answers.getByRole('listitem')).toHaveText([/Ana Silva \(you\)\s+The number 9/, /Ben Costa\s+Nobody before half-time/]);
});

test('US30 Rename my User', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const path = await createPool(page, 'Weekend derby', 'Saturday’s derby, before kick-off.');
	const header = page.getByRole('banner');
	await header.getByRole('link', { name: 'Ana Silva', exact: true }).click();
	await page.getByRole('link', { name: 'Edit account' }).click();
	await expect(page.getByRole('heading', { name: 'Your account' })).toBeVisible();
	await page.getByLabel('Name').fill('Ana Pereira');
	await page.getByRole('button', { name: 'Save name' }).click();
	await expect(header.getByText('Ana Pereira', { exact: true })).toBeVisible();
	await open(page, path);
	await expect(page.getByText('By Ana Pereira', { exact: true })).toBeVisible();
});

test('US31 See a pool’s leaderboard', async ({ record, browser }) => {
	const { ana, ben, cleo } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await poolWith(page, 'Cup final');
	await pick(page, 'Home', '2–3');
	// After resolving: Ana 2–0, Ben 1–1, Cleo 0–2, so no tie leaves the order to chance.
	await offCamera(browser, ben, async (other) => {
		await join(other, path);
		await pick(other, 'Home', '0–1');
	});
	await offCamera(browser, cleo, async (other) => {
		await join(other, path);
		await pick(other, 'Away', '4 or more');
	});
	await closePool(path);
	await open(page, path);
	await resolve(page, WINNER.statement, 'Home');
	await resolve(page, GOALS.statement, '2–3');
	await expect((await leaderboard(page)).getByRole('rowheader')).toHaveText([
		'Ana Silva (you)',
		'Ben Costa',
		'Cleo Dias'
	]);
});

test('US33 Resolve an open-ended Bet', async ({ record, browser }) => {
	const { ana, ben } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await poolWith(page, 'Weekend derby', []);
	await addTextBet(page, SCORER);
	await answerText(page, SCORER, 'The number 9');
	await offCamera(browser, ben, async (other) => {
		await join(other, path);
		await answerText(other, SCORER, 'Nobody before half-time');
	});
	await closePool(path);
	await open(page, path);
	await resolveText(page, SCORER, {
		[ana.name]: 'correct',
		[ben.name]: 'incorrect'
	});
	const answers = betCard(page, SCORER).getByRole('region', { name: "Everyone's answers" });
	await answers.scrollIntoViewIfNeeded();
	await expect(answers.getByRole('listitem')).toHaveText([
		/Ana Silva \(you\)\s+The number 9\s+Correct/,
		/Ben Costa\s+Nobody before half-time\s+Incorrect/
	]);
});

test('US35 Request to join and leave a Pool', async ({ record, browser }) => {
	const { ana, ben } = people();
	// Ana, the Creator, stays logged in off camera to approve Ben's request.
	const anaContext = await browser.newContext();
	const anaPage = await anaContext.newPage();
	await logInAsNewUser(anaPage, ana);
	const path = await poolWith(anaPage, 'Weekend derby', [WINNER]);
	const page = await record();
	await logInAsNewUser(page, ben);
	await open(page, path);
	const membership = page.getByRole('region', { name: 'Membership' });
	await membership.getByRole('button', { name: 'Request to join' }).click();
	await expect(membership.getByText('Your request to join is pending.')).toBeVisible();
	await open(anaPage, path);
	await anaPage.getByRole('link', { name: 'Members, 1 pending join request' }).click();
	await anaPage.waitForURL(`${path}/members`);
	await anaPage.getByRole('button', { name: `Approve ${ben.name}` }).click();
	await expect(anaPage.getByText('No pending requests.')).toBeVisible();
	await anaContext.close();
	await open(page, path);
	await pickOutcome(page, WINNER.statement, 'Away');
	await membership.getByRole('button', { name: 'Leave pool' }).click();
	await expect(membership.getByRole('button', { name: 'Request to join' })).toBeVisible();
	await expect(betCard(page, WINNER.statement).getByText('Your pick: Away')).toBeVisible();
});

test('US37 Unlisted Pools', async ({ record, browser }) => {
	const { ana, ben } = people();
	let path = '';
	await offCamera(browser, ana, async (anaPage) => {
		path = await createPool(anaPage, 'Friends-only derby', 'Saturday’s derby, before kick-off.', { listed: false });
		await addBet(anaPage, WINNER);
	});
	const page = await record();
	await logInAsNewUser(page, ben);
	await expect(page.getByRole('link', { name: 'Friends-only derby', exact: true })).toHaveCount(0);
	await open(page, path);
	await expect(page.getByText('This pool is unlisted. Only its members can see its bets and leaderboard.')).toBeVisible();
	const membership = page.getByRole('region', { name: 'Membership' });
	await membership.getByRole('button', { name: 'Request to join' }).click();
	await expect(membership.getByText('Your request to join is pending.')).toBeVisible();
});

test('US38 Manage Members', async ({ record, browser }) => {
	const { ana, ben } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER]);
	await offCamera(browser, ben, async (benPage) => {
		await join(benPage, path);
		await pickOutcome(benPage, WINNER.statement, 'Away');
	});
	await open(page, path);
	await page.getByRole('link', { name: /^Members/ }).click();
	await page.waitForURL(`${path}/members`);
	await page.getByRole('button', { name: `Remove ${ben.name}` }).click();
	await page.getByRole('button', { name: 'Confirm remove' }).click();
	await expect(page.getByRole('button', { name: `Remove ${ben.name}` })).toHaveCount(0);
	await closePool(path);
	await open(page, path);
	await expect((await leaderboard(page)).getByText('former member')).toBeVisible();
});

test('US39 See My Pools and Explore on home', async ({ record, browser }) => {
	const { ana, ben } = people();
	await offCamera(browser, ben, async (benPage) => {
		await createPool(benPage, 'Open league', 'Anyone can ask to join.', { listed: true });
	});
	const page = await record();
	await logInAsNewUser(page, ana);
	await closePool(await createPool(page, 'Last season', 'Our closed one.', { listed: false }));
	await createPool(page, 'This season', 'Our open one.', { listed: false });
	await open(page, '/');
	const heading = (name: string) => page.getByRole('heading', { name, exact: true, level: 2 });
	await expect(heading('This season')).toBeVisible();
	await expect(heading('Last season')).toBeVisible();
	await page.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: 'Open', exact: true }).click();
	await expect(heading('Last season')).toHaveCount(0);
	await page.getByRole('navigation', { name: 'Pool tabs' }).getByRole('link', { name: 'Explore' }).click();
	await expect(heading('Open league')).toBeVisible();
	await expect(heading('This season')).toHaveCount(0);
});

test('US40 Search Pools by name', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	await createPool(page, 'World Cup', 'The big one.', { listed: true });
	await createPool(page, 'Euro', 'The other one.', { listed: true });
	await open(page, '/');
	const heading = (name: string) => page.getByRole('heading', { name, exact: true, level: 2 });
	const search = page.getByRole('searchbox', { name: 'Search pools by name' });

	await search.fill('cup');
	await expect(heading('World Cup')).toBeVisible();
	await expect(heading('Euro')).toHaveCount(0);

	await search.fill('/^world/');
	await expect(heading('World Cup')).toBeVisible();

	await search.fill('/(/');
	await expect(page.getByRole('alert')).toHaveText('Invalid search pattern');

	await search.fill('/^world/');
	await expect(heading('World Cup')).toBeVisible();
	await expect(page.getByRole('alert')).toHaveCount(0);
});

test('US41 Filter Pools by Creator', async ({ record, browser }) => {
	const marta = { email: 'marta.us41@example.test', name: 'Marta Rocha' };
	const rui = { email: 'rui.us41@example.test', name: 'Rui Pires' };
	await offCamera(browser, marta, async (other) => {
		await createPool(other, 'Marta’s championship', 'The pool I run.', { listed: true });
	});
	await offCamera(browser, rui, async (other) => {
		await createPool(other, 'Rui’s championship', 'The pool my friend runs.', { listed: true });
	});
	const page = await record();
	await open(page, '/');
	const createdBy = page.getByRole('combobox', { name: 'Created by' });
	await createdBy.click();
	await page.getByRole('searchbox', { name: 'Filter Users' }).fill('mar');
	await page.getByRole('checkbox', { name: 'Marta Rocha', exact: true }).click();
	await page.waitForURL((url) => url.searchParams.get('creatorName') === 'Marta Rocha');
	await expect(page.getByRole('heading', { name: 'Marta’s championship', exact: true, level: 2 })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Rui’s championship', exact: true, level: 2 })).toHaveCount(0);
	await expect(createdBy).toHaveText('Marta Rocha');
});

test('US42 Filter Pools by Member', async ({ record, browser }) => {
	// The recording suite shares a database, including the Users and Pools from US41.
	const marta = { email: 'marta.us42@example.test', name: 'Marta Nunes' };
	const rui = { email: 'rui.us42@example.test', name: 'Rui Almeida' };
	const cleo = { email: 'cleo.us42@example.test', name: 'Cleo Ramos' };
	const martaPoolName = 'Marta’s derby';
	let martaPool = '';
	await offCamera(browser, marta, async (other) => {
		martaPool = await createPool(other, martaPoolName, 'The pool Rui plays in.', { listed: true });
	});
	await offCamera(browser, rui, async (other) => {
		await join(other, martaPool);
		await createPool(other, 'Rui’s league', 'The pool Rui runs.', { listed: true });
	});
	await offCamera(browser, cleo, async (other) => {
		await createPool(other, 'Cleo’s cup', 'The pool Rui does not play in.', { listed: true });
	});
	const page = await record();
	await open(page, '/');
	const member = page.getByRole('combobox', { name: 'Member' });
	const memberOptions = page.getByRole('dialog', { name: 'Member options' });
	await member.click();
	await memberOptions.getByRole('searchbox').fill('rui');
	await memberOptions.getByRole('checkbox', { name: rui.name, exact: true }).click();
	await page.waitForURL((url) => url.searchParams.get('memberName') === rui.name);
	await expect(page.getByRole('heading', { name: martaPoolName, exact: true, level: 2 })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Rui’s league', exact: true, level: 2 })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Cleo’s cup', exact: true, level: 2 })).toHaveCount(0);
	await expect(member).toHaveText(rui.name);
});

test('US45 Change the deadline and close picking early', async ({ record, browser }) => {
	const { ana, ben } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER]);
	await offCamera(browser, ben, async (other) => {
		await join(other, path);
		await pickOutcome(other, WINNER.statement, 'Away');
	});
	await open(page, path);
	const manage = await openManagePool(page);
	await manage.getByRole('button', { name: 'Edit pool' }).click();
	await manage.getByLabel('Deadline').fill('2030-06-20T20:00');
	await manage.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Deadline 20 Jun 2030, 20:00')).toBeVisible();
	await manage.getByRole('button', { name: 'Close picking now' }).click();
	await page.getByRole('form', { name: 'Close picking now?' }).getByRole('button', { name: 'Confirm close' }).click();
	await expect(page.getByText('Closed', { exact: true })).toBeVisible();
	await backToPool(page, path);
	const picks = betCard(page, WINNER.statement).getByRole('region', { name: "Everyone's picks" });
	await picks.scrollIntoViewIfNeeded();
	await expect(picks).toContainText(ben.name);
});

test('US32 See a record over several pools', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);

	const winterCup = await poolWith(page, 'Winter cup', [WINNER]);
	await pickOutcome(page, WINNER.statement, 'Home');
	await closePool(winterCup);
	await open(page, winterCup);
	await resolve(page, WINNER.statement, 'Home');

	const summerDerby = await poolWith(page, 'Summer derby', [WINNER]);
	await pickOutcome(page, WINNER.statement, 'Away');
	await closePool(summerDerby);
	await open(page, summerDerby);
	await resolve(page, WINNER.statement, 'Home');

	// US34 opens the Record on every played Pool; choosing one narrows it.
	await (await leaderboard(page)).getByRole('link', { name: 'Ana Silva', exact: true }).click();
	await expect(page.getByRole('definition')).toHaveText(['2 of 2', '50%', '1', '1']);
	await page.getByText('Choose Pools').click();
	await page.getByRole('checkbox', { name: 'Summer derby' }).uncheck();
	await page.getByRole('button', { name: 'Show record' }).click();
	await expect(page.getByRole('definition')).toHaveText(['1 of 1', '100%', '1', '0']);
	await page.getByRole('region', { name: 'Over 1 Pool' }).scrollIntoViewIfNeeded();
});

test('US34 See a User’s Record over the Pools they played', async ({ record, browser }) => {
	const { ana, ben } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const cupFinal = await poolWith(page, 'Cup final', [WINNER]);
	await pickOutcome(page, WINNER.statement, 'Home');
	// Ben plays the Cup final with Ana, and wins a league of his own that she never played.
	await offCamera(browser, ben, async (benPage) => {
		await join(benPage, cupFinal);
		await pickOutcome(benPage, WINNER.statement, 'Away');
		const league = await poolWith(benPage, 'Spring league', [WINNER]);
		await pickOutcome(benPage, WINNER.statement, 'Home');
		await closePool(league);
		await open(benPage, league);
		await resolve(benPage, WINNER.statement, 'Home');
	});
	await closePool(cupFinal);
	await open(page, cupFinal);
	await resolve(page, WINNER.statement, 'Home');

	await (await leaderboard(page)).getByRole('link', { name: ben.name, exact: true }).click();
	await expect(page.getByRole('definition')).toHaveText(['1 of 2', '50%', '1', '1']);
	await page.getByRole('navigation', { name: 'Pools to count' }).getByRole('link', { name: 'Played together' }).click();
	await expect(page.getByRole('definition')).toHaveText(['0 of 1', '0%', '0', '1']);

	await page.getByRole('banner').getByRole('link', { name: ana.name, exact: true }).click();
	await expect(page.getByText('Your record')).toBeVisible();
	await expect(page.getByRole('definition')).toHaveText(['1 of 1', '100%', '1', '0']);
	await expect(page.getByRole('link', { name: 'Edit account' })).toBeVisible();
});

test('US57 Reset my password', async ({ record }) => {
	const { ana } = people();
	await seedUser(ana);
	const page = await record();
	await open(page, '/login');
	await page.getByRole('link', { name: 'Forgot password?' }).click();
	await waitForHydration(page);
	const before = await emailCount(ana.email);
	await page.getByLabel('Email').fill(ana.email);
	await page.getByRole('button', { name: 'Send reset link' }).click();
	await expect(page.getByText('If an Account exists for that address, we sent a link.')).toBeVisible();
	await open(page, await linkInEmail(ana.email, before)); // the link in the email
	await page.getByRole('button', { name: 'Continue to reset your password' }).click();
	await page.waitForURL('/reset-password');
	await waitForHydration(page);
	await page.getByLabel('New password').fill('a-new-password');
	await page.getByRole('button', { name: 'Save new password' }).click();
	await page.waitForURL('/');
	await expect(page.getByRole('banner').getByText(ana.name, { exact: true })).toBeVisible();
});

test('US49 Edit a Pool', async ({ record, browser }) => {
	const { ana, ben, cleo } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await createPool(page, 'Weekend derby', 'First half only.', { listed: false });
	await addBet(page, WINNER);

	for (const guest of [ben, cleo]) {
		await offCamera(browser, guest, async (other) => {
			await open(other, path);
			await other.getByRole('region', { name: 'Membership' }).getByRole('button', { name: 'Request to join' }).click();
			await expect(other.getByText('Your request to join is pending.')).toBeVisible();
		});
	}

	await open(page, path);
	const manage = await openManagePool(page);
	await manage.getByRole('button', { name: 'Edit pool' }).click();
	await manage.getByLabel('Name').fill('Unsaved name');
	await manage.getByRole('form', { name: 'Edit pool details' }).getByRole('button', { name: 'Cancel' }).click();
	await manage.getByRole('button', { name: 'Edit pool' }).click();
	await expect(manage.getByLabel('Name')).toHaveValue('Weekend derby');
	await manage.getByLabel('Name').fill('City derby');
	await manage.getByLabel('Description (optional)').fill('Full ninety minutes, open to all.');
	await manage.getByLabel('Listed').check();
	await manage.getByRole('button', { name: 'Save changes' }).click();
	await expect(manage.getByRole('status')).toHaveText('Changes saved.');
	await backToPool(page, path);
	await expect(page.getByRole('heading', { name: 'City derby', level: 1 })).toBeVisible();

	await page.getByRole('link', { name: 'Members, 2 pending join requests' }).click();
	await page.waitForURL(`${path}/members`);
	await page.getByRole('region', { name: 'Join requests' }).getByRole('button', { name: 'Approve all' }).click();
	await expect(page.getByRole('region', { name: 'Join requests' }).getByText('No pending requests.')).toBeVisible();
	await expect(page.getByRole('region', { name: 'Current members' }).getByRole('listitem')).toHaveCount(3);
});

test('US51 Delete a Bet', async ({ record, browser }) => {
	const page = await record();
	const { ana, ben } = people();
	await logInAsNewUser(page, ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER, GOALS]);
	await offCamera(browser, ben, async (member) => {
		await join(member, path);
		await pickOutcome(member, WINNER.statement, 'Home');
	});
	await open(page, path);
	const card = betCard(page, WINNER.statement);
	await card.getByRole('button', { name: 'Delete bet' }).click();
	await expect(card.getByRole('form', { name: 'Confirm bet deletion' })).toContainText('This will delete the bet and 1 pick.');
	await card.getByRole('button', { name: 'Cancel' }).click();
	await expect(card).toBeVisible();
	await card.getByRole('button', { name: 'Delete bet' }).click();
	await card.getByRole('button', { name: 'Confirm deletion' }).click();
	await expect(card).toHaveCount(0);
	await expect(betCard(page, GOALS.statement)).toBeVisible();
});

test('US46 Lock picks', async ({ record, browser }) => {
	const { ana, ben } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await poolWith(page, 'Kickoff lock', [WINNER]);
	await offCamera(browser, ben, async (member) => {
		await join(member, path);
		await pickOutcome(member, WINNER.statement, 'Away');
	});
	await open(page, path);
	const manage = await openManagePool(page);
	await manage.getByRole('button', { name: 'Lock picks now' }).click();
	await page.getByRole('form', { name: 'Lock picks now?' }).getByRole('button', { name: 'Confirm lock' }).click();
	await expect(page.getByText('Locked', { exact: true })).toBeVisible();
	await backToPool(page, path);
	await expect(betCard(page, WINNER.statement).getByText('Picks are locked.')).toBeVisible();
	await expect(betCard(page, WINNER.statement).getByRole('region', { name: "Everyone's picks" })).toHaveCount(0);

	// Unlock by clearing the lock time before the deadline
	await openManagePool(page);
	await manage.getByRole('button', { name: 'Edit pool' }).click();
	await manage.getByRole('button', { name: 'Clear lock' }).click();
	await manage.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Open', { exact: true })).toBeVisible();
});

test('US52 Delete a Pool', async ({ record, browser }) => {
	const page = await record();
	const { ana, ben } = people();
	await logInAsNewUser(page, ana);
	const poolName = 'Thursday derby';
	const path = await poolWith(page, poolName);
	await offCamera(browser, ben, async (member) => {
		await join(member, path);
		await pickOutcome(member, WINNER.statement, 'Home');
	});
	await open(page, path);
	const manage = await openManagePool(page);
	const deleteButton = manage.getByRole('button', { name: 'Delete pool', exact: true });
	const confirmation = manage.getByRole('form', { name: 'Confirm pool deletion' });
	await deleteButton.click();
	await expect(confirmation).toBeVisible();
	await confirmation.getByRole('button', { name: 'Cancel' }).click();
	await expect(deleteButton).toBeEnabled();
	await deleteButton.click();
	await confirmation.getByRole('button', { name: 'Confirm deletion' }).click();
	await expect(page).toHaveURL('/');
	await expect(page.getByText('No pools here yet.')).toBeVisible();
});

test('US50 Edit a Bet', async ({ record, browser }) => {
	const { ana, ben } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await createPool(page, 'Weekend derby', 'Before kick-off.');
	await addBet(page, WINNER);

	// First edit with no Picks: every field changes
	const card = betCard(page, WINNER.statement);
	await card.getByRole('button', { name: 'Edit' }).click();
	await card.getByLabel('Bet statement').fill('Who wins in 90 minutes?');
	await card.getByLabel('Option 3', { exact: true }).fill('Tie');
	await card.getByRole('button', { name: 'Save changes' }).click();
	await expect(betCard(page, 'Who wins in 90 minutes?').getByRole('status').filter({ hasText: 'Changes saved.' })).toHaveText('Changes saved.');

	// Ben joins and makes a Pick off camera
	await offCamera(browser, ben, async (other) => {
		await join(other, path);
		await pickOutcome(other, 'Who wins in 90 minutes?', 'Home');
	});

	// Reload and edit with Picks: Pick count shows and only statement and presentation can change
	await open(page, path);
	const pickedCard = betCard(page, 'Who wins in 90 minutes?');
	await pickedCard.getByRole('button', { name: 'Edit' }).click();
	await expect(pickedCard.getByText('1 pick so far. Only the statement, presentation and times can change.')).toBeVisible();
	await expect(pickedCard.getByRole('radio', { name: 'Multiple choice' })).toHaveCount(0);
	await expect(pickedCard.getByLabel('Option 1', { exact: true })).toHaveCount(0);
	await pickedCard.getByLabel('Bet statement').fill('Who wins the derby?');
	await pickedCard.getByRole('radio', { name: 'Dropdown' }).check();
	await pickedCard.getByRole('button', { name: 'Save changes' }).click();
	await expect(betCard(page, 'Who wins the derby?').getByRole('status').filter({ hasText: 'Changes saved.' })).toHaveText('Changes saved.');
	await expect(betCard(page, 'Who wins the derby?').getByRole('combobox', { name: 'Your pick' })).toBeVisible();
});

test('US53 Confirm before Resolution', async ({ record }) => {
	const { ana } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await poolWith(page, 'Cup final', [WINNER, GOALS]);
	await closePool(path);
	await open(page, path);

	const winnerCard = betCard(page, WINNER.statement);
	await winnerCard.getByLabel('Winning outcome').selectOption({ label: 'Home' });
	await winnerCard.getByRole('button', { name: 'Resolve bet' }).click();
	const winnerConfirm = winnerCard.getByRole('region', { name: 'Confirm resolution' });
	await expect(winnerConfirm.getByText('Home wins. Resolve?')).toBeVisible();
	await winnerConfirm.getByRole('button', { name: 'Cancel' }).click();
	await expect(winnerConfirm).toHaveCount(0);

	await winnerCard.getByRole('button', { name: 'Resolve bet' }).click();
	await winnerConfirm.getByRole('button', { name: 'Yes' }).click();
	await expect(winnerCard.getByText('Resolved — winning outcome: Home')).toBeVisible();

	const goalsCard = betCard(page, GOALS.statement);
	await goalsCard.getByLabel('Winning outcome').selectOption({ label: '2–3' });
	await goalsCard.getByRole('button', { name: 'Resolve bet' }).click();
	const goalsConfirm = goalsCard.getByRole('region', { name: 'Confirm resolution' });
	await expect(goalsConfirm.getByText('2–3 wins. Resolve?')).toBeVisible();
	await goalsConfirm.getByRole('button', { name: "Don't ask again" }).click();
	await expect(goalsConfirm).toHaveCount(0);

	await goalsCard.getByRole('button', { name: 'Resolve bet' }).click();
	await expect(goalsCard.getByText('Resolved — winning outcome: 2–3')).toBeVisible();

	await open(page, '/account');
	const setting = page.getByLabel('Ask before resolving a Bet');
	await expect(setting).not.toBeChecked();
	await setting.check();
	await expect(page.getByRole('status')).toHaveText('Saved.');
});

test('US54 Bets awaiting Resolution and Resolved Pools', async ({ record }) => {
	const { ana } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await poolWith(page, 'Weekend derby', [WINNER, GOALS]);
	await closePool(path);

	await open(page, '/');
	const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Weekend derby', level: 2 }) });
	await expect(card.getByText('Needs resolution', { exact: true })).toBeVisible();

	await card.getByRole('link', { name: 'Weekend derby' }).click();
	await page.waitForURL(path);
	await waitForHydration(page);
	await expect(betCard(page, WINNER.statement).getByText('Awaiting resolution', { exact: true })).toBeVisible();
	await expect(
		(await openManagePool(page)).getByText('2 bets await resolution', { exact: true })
	).toBeVisible();

	await backToPool(page, path);
	await resolve(page, WINNER.statement, 'Home');
	await expect(
		(await openManagePool(page)).getByText('1 bet awaits resolution', { exact: true })
	).toBeVisible();
	await backToPool(page, path);
	await resolve(page, GOALS.statement, '2–3');
	await expect(page.getByText('Resolved', { exact: true })).toBeVisible();

	await open(page, '/');
	const statusNav = page.getByRole('navigation', { name: 'Status' });
	await statusNav.getByRole('link', { name: 'Closed', exact: true }).click();
	await expect(card.getByText('Resolved', { exact: true })).toBeVisible();
	await expect(card.getByText('Needs resolution')).toHaveCount(0);
});

test('US55 Warn about a Pool with no Bets', async ({ record }) => {
	const page = await record();
	await logInAsNewUser(page, people().ana);
	const path = await createPool(page, 'Weekend derby', 'Saturday’s derby, before kick-off.');
	await open(page, path);
	const warning = page.getByText('This pool has no bets yet. Add a bet before sharing it.');
	await expect(warning).toBeVisible();
	await addBet(page, WINNER);
	await expect(warning).toHaveCount(0);
});

test('US48 Pick visibility and reveal', async ({ record, browser }) => {
	const { ana, ben } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await createPool(page, 'Cup final', 'Saturday’s derby, before kick-off.', {
		pickVisibility: 'at_reveal_time',
		revealAt: '2030-06-15T13:30'
	});
	await addBet(page, WINNER);
	await addBet(page, GOALS);
	await offCamera(browser, ben, async (member) => {
		await join(member, path);
		await pickOutcome(member, WINNER.statement, 'Away');
		await pickOutcome(member, GOALS.statement, '0–1');
	});
	await closePool(path);
	await open(page, path);
	await expect(page.getByText('Picks show at the reveal time', { exact: false })).toBeVisible();
	const card = betCard(page, WINNER.statement);
	await expect(card.getByRole('region', { name: "Everyone's picks" })).toBeVisible();
	await resolve(page, WINNER.statement, 'Away');

	const manage = await openManagePool(page);
	await manage.getByRole('button', { name: 'Reveal now' }).click();
	await manage.getByRole('form', { name: 'Reveal now?' }).getByRole('button', { name: 'Confirm reveal' }).click();
	await expect(manage.getByRole('button', { name: 'Reveal now' })).toHaveCount(0);
	await backToPool(page, path);
	await expect(card.getByRole('region', { name: "Everyone's picks" })).toBeVisible();
	await leaderboard(page);
});

test('US58 Confirm my email', async ({ record }) => {
	const { ana } = people();
	const page = await record();
	await open(page, '/signup');
	await page.getByLabel('Email').fill(ana.email);
	await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
	await page.getByLabel('Name').fill(ana.name);
	await page.getByRole('button', { name: 'Sign up' }).click();
	await expect(page.getByText('Check your inbox')).toBeVisible();
	await open(page, await linkInEmail(ana.email)); // the link in the email
	await page.getByRole('button', { name: 'Confirm my email' }).click();
	await page.waitForURL('/');
	await expect(page.getByRole('banner').getByText(ana.name, { exact: true })).toBeVisible();
});

test('US56 Withdraw a Pick', async ({ record, browser }) => {
	const { ana, ben } = people();
	let path = '';
	await offCamera(browser, ana, async (creator) => {
		path = await poolWith(creator, 'Weekend derby', [WINNER]);
	});

	const page = await record();
	await logInAsNewUser(page, ben);
	await join(page, path);
	await pickOutcome(page, WINNER.statement, 'Home');
	const card = betCard(page, WINNER.statement);
	await card.getByRole('button', { name: 'Withdraw', exact: true }).click();
	await expect(card.getByRole('status')).toHaveText('Pick withdrawn.');
	await pickOutcome(page, WINNER.statement, 'Away');
});

test('US47 Per-Bet lock and deadline', async ({ record, browser }) => {
	const { ana, ben } = people();
	const page = await record();
	await logInAsNewUser(page, ana);
	const path = await createPool(page, 'Matchday', 'Matches on different days.');
	await page.getByLabel('Bet pick lock (optional)').fill('2030-06-14T18:00');
	await page.getByLabel('Bet deadline (optional)').fill('2030-06-14T20:00');
	await addBet(page, WINNER);
	await addBet(page, GOALS);
	await offCamera(browser, ben, async (member) => {
		await join(member, path);
		await pick(member, 'Home', '2–3');
	});

	// Off camera, Saturday's match is played: the server judges Bet times by its real clock.
	await setBetTimes(path, WINNER.statement, { lock_at: '2026-05-31T10:00:00Z', deadline: '2026-05-31T12:00:00Z' });
	await open(page, path);
	await expect(betCard(page, WINNER.statement).getByText('Closed', { exact: true })).toBeVisible();
	await resolve(page, WINNER.statement, 'Home');
	await expect(page.getByText('Open', { exact: true })).toBeVisible(); // the Pool and its other Bet play on
	await expect(row(await leaderboard(page), ben.name)).toBeVisible();

	// Sunday's kick-off comes early: Ana locks only that Bet's Picks now, on its card (AC 47.6).
	const goals = betCard(page, GOALS.statement);
	await goals.getByRole('button', { name: 'Lock picks now' }).click();
	await goals.getByRole('form', { name: 'Lock picks on this bet now?' }).getByRole('button', { name: 'Confirm lock' }).click();
	await expect(goals.getByText('Locked', { exact: true })).toBeVisible();
});
