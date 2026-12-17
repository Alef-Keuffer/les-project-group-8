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
	options: [
		{ id: 'o1', label: 'Porto' },
		{ id: 'o2', label: 'Benfica' },
		{ id: 'o3', label: 'Draw' }
	],
	created_at: ''
};

function pick(id: string, name: string, outcome_id: string, bet_id = 'b1'): Pick {
	return { id, bet_id, user_id: id, user: { id, name }, outcome_id, answer_text: null, created_at: '', former_member: false };
}

const textBet: Bet = { ...bet, answer_type: 'text', options: [], resolution: null };

function answer(id: string, name: string, answer_text: string): Pick {
	return { id, bet_id: 'b1', user_id: id, user: { id, name }, outcome_id: null, answer_text, created_at: '', former_member: false };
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

	it('shows the result, your own Pick and one bar per Outcome, winner first', async () => {
		const screen = await render(BetPicks, { bet });
		await expect.element(screen.getByRole('status')).toHaveTextContent('Resolved — winning outcome: Porto');
		await expect.element(screen.getByText('You picked Porto — correct')).toBeVisible();
		const bars = screen.getByRole('listitem');
		await expect.element(bars.nth(0)).toHaveTextContent('Porto Winner Ana (you) 1 pick');
		await expect.element(bars.nth(1)).toHaveTextContent('Benfica Bruno 1 pick');
		await expect.element(bars.nth(2)).toHaveTextContent('Draw 0 picks');
		await expect.element(screen.getByRole('link', { name: 'Bruno' })).toHaveAttribute('href', '/record/b');
		await expect.element(screen.getByRole('link', { name: 'Carla' })).not.toBeInTheDocument();
	});

	it('tells you when your Pick lost', async () => {
		page.data.user = { id: 'b', name: 'Bruno' };
		const screen = await render(BetPicks, { bet });
		await expect.element(screen.getByText('You picked Benfica — Porto won')).toBeVisible();
	});

	it('lists the bars in the given order before the Bet is resolved', async () => {
		const screen = await render(BetPicks, { bet: { ...bet, resolution: null } });
		await expect.element(screen.getByRole('status')).not.toBeInTheDocument();
		await expect.element(screen.getByRole('listitem').nth(0)).toHaveTextContent('Porto Ana (you) 1 pick');
		await expect.element(screen.getByText('Winner')).not.toBeInTheDocument();
	});

	it('tags the Picks of former Members only (38.6)', async () => {
		page.data.picks = [{ ...pick('a', 'Ana', 'o1'), former_member: true }, pick('b', 'Bruno', 'o2')];
		const screen = await render(BetPicks, { bet });
		await expect.element(screen.getByRole('listitem').nth(0).getByText('former member')).toBeVisible();
		expect(screen.getByText('former member', { exact: true }).all()).toHaveLength(1);
	});

	it('says so when nobody picked', async () => {
		page.data.picks = [];
		const screen = await render(BetPicks, { bet });
		await expect.element(screen.getByText('No picks for this bet.')).toBeVisible();
	});

	it.each(['visitor', 'load failure'])('shows only the winning Outcome on %s', async (scenario) => {
		if (scenario === 'visitor') page.data.user = null;
		else page.data.pickLoadError = 'down';
		const screen = await render(BetPicks, { bet });
		await expect.element(screen.getByRole('status')).toHaveTextContent('Resolved — winning outcome: Porto');
		await expect.element(screen.getByText('Draw', { exact: true })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('link', { name: 'Bruno' })).not.toBeInTheDocument();
		await expect.element(screen.getByText(/You picked/)).not.toBeInTheDocument();
	});

	it("lists everyone's answers to a free-text Bet", async () => {
		page.data.picks = [answer('a', 'Ana', 'Ronaldo'), answer('b', 'Bruno', 'Messi')];
		const screen = await render(BetPicks, { bet: textBet });
		await expect.element(screen.getByRole('heading', { name: "Everyone's answers" })).toBeVisible();
		const items = screen.getByRole('listitem');
		await expect.element(items.nth(0)).toHaveTextContent('Ana (you) Ronaldo');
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
		await expect.element(items.nth(0)).toHaveTextContent('Ana (you) Ronaldo Correct');
		await expect.element(items.nth(1)).toHaveTextContent('Bruno Messi Incorrect');
	});

	it('hides resolved free-text answers when nobody is logged in', async () => {
		page.data.user = null;
		page.data.picks = [{ ...answer('a', 'Ana', 'Ronaldo'), is_correct: true }];
		const screen = await render(BetPicks, { bet: { ...textBet, resolution: { type: 'text' } } });
		await expect.element(screen.getByRole('heading', { name: "Everyone's answers" })).not.toBeInTheDocument();
	});

	it.each([
		['the Pool is open', () => (page.data.pool = { status: 'OPEN' })],
		['the Pool is locked', () => (page.data.pool = { status: 'LOCKED' })],
		['nobody is logged in', () => (page.data.user = null)],
		['the Picks failed to load', () => (page.data.pickLoadError = 'down')]
	])('shows nothing when %s', async (_, setUp) => {
		setUp();
		const screen = await render(BetPicks, { bet });
		await expect.element(screen.getByRole('heading', heading)).not.toBeInTheDocument();
	});
});
