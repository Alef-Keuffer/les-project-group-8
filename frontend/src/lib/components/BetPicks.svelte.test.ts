import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { Bet, Pick } from '#lib/types.ts';
import BetPicks from './BetPicks.svelte';

// The component reads the route's data from `page`; each test sets it here.
const page = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));
vi.mock('$app/state', () => ({ page }));

const bet: Bet = {
	id: 'b1',
	pool_id: 'p1',
	statement: 'Who wins?',
	answer_type: 'choice',
	presentation: 'radio',
	resolution: { type: 'choice', winning_outcome_id: 'o1' },
	revealed: true,
	options: [
		{ id: 'o1', label: 'Porto' },
		{ id: 'o2', label: 'Benfica' },
		{ id: 'o3', label: 'Draw' }
	],
	created_at: ''
};

function pick(id: string, name: string, outcome_id: string, bet_id = 'b1'): Pick {
	return { id, bet_id, user_id: id, user: { id, name }, outcome_id, answer_text: null, created_at: '', former_member: false, results_at_reveal: false };
}

const textBet: Bet = { ...bet, answer_type: 'text', options: [], resolution: null };

function answer(id: string, name: string, answer_text: string): Pick {
	return { id, bet_id: 'b1', user_id: id, user: { id, name }, outcome_id: null, answer_text, created_at: '', former_member: false, results_at_reveal: false };
}

const heading = { name: "Everyone's picks" };

describe('BetPicks', () => {
	beforeEach(() => {
		page.data = {
			pool: { status: 'CLOSED' },
			user: { id: 'a', name: 'Ana' },
			picks: [pick('a', 'Ana', 'o1'), pick('b', 'Bruno', 'o2'), pick('c', 'Carla', 'o1', 'b2')]
		};
	});

	it("shows the winning Outcome once and separates correct Picks from other Picks", async () => {
		const screen = await render(BetPicks, { bet });
		const correct = screen.getByRole('region', { name: 'Correct picks' });
		await expect.element(screen.getByRole('status')).toHaveTextContent('Resolved — winning outcome: Porto');
		await expect.element(correct.getByRole('listitem')).toHaveTextContent('Ana Your pick');
		await expect.element(screen.getByText('Other outcomes')).toBeVisible();
		await screen.getByText('Other outcomes').click();
		await expect.element(screen.getByText('Benfica', { exact: true })).toBeVisible();
		await expect.element(screen.getByText('Draw', { exact: true })).toBeVisible();
		await expect.element(screen.getByRole('link', { name: 'Bruno' })).toBeVisible();
		await expect.element(screen.getByRole('link', { name: 'Bruno' })).toHaveAttribute('href', '/record/b');
		await expect.element(screen.getByRole('link', { name: 'Carla' })).not.toBeInTheDocument();
		expect(screen.getByText('Porto', { exact: true }).all()).toHaveLength(1);
		expect(screen.getByRole('link', { name: 'Ana' }).all()).toHaveLength(1);
	});

	it('reports when there are Picks but none for the winner', async () => {
		page.data.picks = [pick('b', 'Bruno', 'o2')];
		const screen = await render(BetPicks, { bet });
		await expect.element(screen.getByText('Nobody picked the winner.')).toBeVisible();
		await screen.getByText('Other outcomes').click();
		await expect.element(screen.getByRole('link', { name: 'Bruno' })).toBeVisible();
	});

	it('tags the Picks of former Members only (38.6)', async () => {
		page.data.picks = [{ ...pick('a', 'Ana', 'o1'), former_member: true }, pick('b', 'Bruno', 'o2')];
		const screen = await render(BetPicks, { bet });
		await expect.element(screen.getByRole('region', { name: 'Correct picks' }).getByRole('listitem')).toHaveTextContent('Ana former member Your pick');
		await screen.getByText('Other outcomes').click();
		await expect.element(screen.getByRole('link', { name: 'Bruno' })).toBeVisible();
		expect(screen.getByText('former member', { exact: true }).all()).toHaveLength(1);
	});

	it('says so when nobody picked', async () => {
		page.data.picks = [];
		const screen = await render(BetPicks, { bet });
		await expect.element(screen.getByText('No picks for this bet.')).toBeVisible();
	});

	it.each(['visitor', 'load failure'])('keeps outcome labels without revealing pickers on %s', async (scenario) => {
		if (scenario === 'visitor') page.data.user = null;
		else page.data.pickLoadError = 'down';
		const screen = await render(BetPicks, { bet });
		await screen.getByText('Other outcomes').click();
		await expect.element(screen.getByText('Draw', { exact: true })).toBeVisible();
		await expect.element(screen.getByRole('link', { name: 'Bruno' })).not.toBeInTheDocument();
	});

	it("lists everyone's answers to a free-text Bet", async () => {
		page.data.picks = [answer('a', 'Ana', 'Ronaldo'), answer('b', 'Bruno', 'Messi')];
		const screen = await render(BetPicks, { bet: textBet });
		await expect.element(screen.getByRole('heading', { name: "Everyone's answers" })).toBeVisible();
		const items = screen.getByRole('listitem');
		await expect.element(items.nth(0)).toHaveTextContent('Ana Ronaldo');
		await expect.element(items.nth(1)).toHaveTextContent('Bruno Messi');
	});

	it('says so when nobody answered a free-text Bet', async () => {
		page.data.picks = [];
		const screen = await render(BetPicks, { bet: textBet });
		await expect.element(screen.getByText('No answers for this bet.')).toBeVisible();
	});

	it('shows published judgements on a resolved free-text Bet', async () => {
		page.data.picks = [
			{ ...answer('a', 'Ana', 'Ronaldo'), is_correct: true },
			{ ...answer('b', 'Bruno', 'Messi'), is_correct: false }
		];
		const screen = await render(BetPicks, { bet: { ...textBet, resolution: { type: 'text' } } });
		const items = screen.getByRole('listitem');
		await expect.element(items.nth(0)).toHaveTextContent('Ana Ronaldo Correct Your answer');
		await expect.element(items.nth(1)).toHaveTextContent('Bruno Messi Incorrect');
	});

	it('hides resolved free-text answers when nobody is logged in', async () => {
		page.data.user = null;
		page.data.picks = [{ ...answer('a', 'Ana', 'Ronaldo'), is_correct: true }];
		const screen = await render(BetPicks, { bet: { ...textBet, resolution: { type: 'text' } } });
		await expect.element(screen.getByRole('heading', { name: "Everyone's answers" })).not.toBeInTheDocument();
	});

	it.each([
		['the Pool is open and the Bet is not revealed', () => (page.data.pool = { status: 'OPEN' }), { ...bet, revealed: false }],
		['the Pool is locked and the Bet is not revealed', () => (page.data.pool = { status: 'LOCKED' }), { ...bet, revealed: false }],
		['nobody is logged in', () => (page.data.user = null), bet],
		['the Picks failed to load', () => (page.data.pickLoadError = 'down'), bet]
	])('shows nothing when %s', async (_, setUp, shownBet) => {
		setUp();
		const screen = await render(BetPicks, { bet: shownBet });
		await expect.element(screen.getByRole('heading', heading)).not.toBeInTheDocument();
	});

	it('shows everyone’s picks at once when Pick visibility is always, even while open (48.2)', async () => {
		page.data.pool = { status: 'OPEN', creator: { id: 'c', name: 'Cleo' }, decider: { id: 'c', name: 'Cleo' } };
		page.data.user = { id: 'a', name: 'Ana' };
		const screen = await render(BetPicks, { bet: { ...bet, revealed: true, resolution: null } });
		await expect.element(screen.getByRole('heading', heading)).toBeVisible();
	});

	it('shows closed unrevealed picks to the Creator or Decider (48.7)', async () => {
		page.data.pool = {
			status: 'CLOSED',
			creator: { id: 'c', name: 'Cleo' },
			decider: { id: 'a', name: 'Ana' }
		};
		page.data.user = { id: 'a', name: 'Ana' };
		const screen = await render(BetPicks, { bet: { ...bet, revealed: false, resolution: null } });
		await expect.element(screen.getByRole('heading', heading)).toBeVisible();
	});

	it('hides closed unrevealed picks from a Member (48.7)', async () => {
		page.data.pool = {
			status: 'CLOSED',
			creator: { id: 'c', name: 'Cleo' },
			decider: { id: 'c', name: 'Cleo' }
		};
		page.data.user = { id: 'b', name: 'Bruno' };
		const screen = await render(BetPicks, { bet: { ...bet, revealed: false, resolution: null } });
		await expect.element(screen.getByRole('heading', heading)).not.toBeInTheDocument();
	});
});
