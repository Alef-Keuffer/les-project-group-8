import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { Bet, Pick } from '#lib/types.ts';
import BetCard from './BetCard.svelte';
import { finishSubmit, invalidateAll, submittedAction } from './form-actions.mock.ts';

// BetCard's children read `page`; an empty page hides them, so these tests see BetCard alone.
vi.mock('$app/state', () => ({ page: { data: {}, form: null } }));
vi.mock('$app/forms', () => import('./form-actions.mock.ts'));
vi.mock('$app/navigation', () => import('./form-actions.mock.ts'));

const bet: Bet = {
	id: 'b1',
	pool_id: 'p1',
	statement: 'Who wins?',
	answer_type: 'choice',
	presentation: 'radio',
	resolution: null,
	options: [
		{ id: 'o1', label: 'Porto' },
		{ id: 'o2', label: 'Benfica' }
	],
	created_at: ''
};
const user = { id: 'u1', name: 'Ana' };
const pick: Pick = { id: 'k1', bet_id: 'b1', user_id: 'u1', user, outcome_id: 'o2', answer_text: null, created_at: '', former_member: false };
const textBet: Bet = { ...bet, answer_type: 'text', options: [] };
const answer: Pick = { ...pick, outcome_id: null, answer_text: 'Ronaldo' };
const base = { bet, poolStatus: 'OPEN' as const, loggedIn: true, user, loginHref: '/login?next=/pools/p1' };

describe('BetCard', () => {
	beforeEach(() => {
		invalidateAll.mockClear();
	});

	describe('while picks are open', () => {
		it('asks a non-Member to join instead of offering the pick form (35.5)', async () => {
			const screen = await render(BetCard, { ...base, member: false });
			await expect.element(screen.getByRole('radio')).not.toBeInTheDocument();
			await expect.element(screen.getByRole('button', { name: 'Save pick' })).not.toBeInTheDocument();
			await expect.element(screen.getByText('Join this pool to save your pick.')).toBeVisible();
		});

		it('offers radio buttons with nothing picked yet', async () => {
			const screen = await render(BetCard, base);
			await expect.element(screen.getByRole('radio', { name: 'Porto' })).not.toBeChecked();
			await expect.element(screen.getByRole('radio', { name: 'Benfica' })).not.toBeChecked();
			await expect.element(screen.getByRole('button', { name: 'Save pick' })).toBeEnabled();
			await expect.element(screen.getByText('Saved:')).not.toBeInTheDocument();
		});

		it('checks and labels the saved pick', async () => {
			const screen = await render(BetCard, { ...base, pick });
			// The saved option's label carries a "Your pick" tag.
			await expect.element(screen.getByRole('radio', { name: 'Benfica Your pick' })).toBeChecked();
			await expect.element(screen.getByRole('radio', { name: 'Porto', exact: true })).not.toBeChecked();
			await expect.element(screen.getByText('Saved: Benfica')).toBeVisible();
			await expect.element(screen.getByRole('button', { name: 'Change pick' })).toBeVisible();
		});

		it('withdraws the saved Pick and lets the Member choose again (56.1)', async () => {
			const screen = await render(BetCard, { ...base, pick });
			await screen.getByRole('radio', { name: 'Porto' }).click();
			await screen.getByRole('button', { name: 'Withdraw', exact: true }).click();
			expect(submittedAction).toHaveBeenLastCalledWith('?/withdrawPick');
			await expect.element(screen.getByRole('button', { name: 'Withdrawing…' })).toBeDisabled();
			await expect.element(screen.getByRole('button', { name: 'Change pick' })).toBeDisabled();

			await finishSubmit('success', async () => {
				await screen.rerender({ ...base, pick: undefined, form: { withdrawn: true } });
			});
			await expect.element(screen.getByRole('status')).toHaveTextContent('Pick withdrawn.');
			await expect.element(screen.getByRole('button', { name: 'Withdraw', exact: true })).not.toBeInTheDocument();
			await expect.element(screen.getByText('Saved: Benfica')).not.toBeInTheDocument();
			await expect.element(screen.getByRole('radio', { name: 'Porto' })).not.toBeChecked();
			await expect.element(screen.getByRole('radio', { name: 'Benfica' })).not.toBeChecked();
			await expect.element(screen.getByRole('button', { name: 'Save pick' })).toBeEnabled();
		});

		it('keeps the saved Pick and hides Withdraw when the API reports a lock (56.2)', async () => {
			const screen = await render(BetCard, { ...base, pick });
			await screen.getByRole('button', { name: 'Withdraw', exact: true }).click();
			await finishSubmit('failure', async () => {
				await screen.rerender({
					...base,
					pick,
					form: { error: 'Picks are locked for this pool.' }
				});
			});
			expect(invalidateAll).toHaveBeenCalledOnce();
			await screen.rerender({
				...base,
				poolStatus: 'LOCKED',
				pick,
				form: { error: 'Picks are locked for this pool.' }
			});
			await expect.element(screen.getByRole('alert')).toHaveTextContent('Picks are locked for this pool.');
			await expect.element(screen.getByText('Your pick: Benfica')).toBeVisible();
			await expect.element(screen.getByRole('button', { name: 'Withdraw', exact: true })).not.toBeInTheDocument();
		});

		it.each([
			['a Member without a saved Pick', undefined, true],
			['a Pick saved by another Member', { ...pick, user_id: 'u2', user: { id: 'u2', name: 'Ben' } }, true],
			['a Former Member with a saved Pick', { ...pick, former_member: true }, false]
		] as const)('hides Withdraw for %s', async (_, savedPick, member) => {
			const screen = await render(BetCard, { ...base, pick: savedPick, member });
			await expect.element(screen.getByRole('button', { name: 'Withdraw', exact: true })).not.toBeInTheDocument();
		});

		it('offers a dropdown when the Bet asks for one', async () => {
			const screen = await render(BetCard, { ...base, bet: { ...bet, presentation: 'dropdown' }, pick });
			await expect.element(screen.getByRole('combobox', { name: 'Your pick' })).toHaveValue('o2');
			await expect.element(screen.getByRole('radio')).not.toBeInTheDocument();
		});

		it('keeps the submitted option and shows the error after a failed save', async () => {
			const screen = await render(BetCard, { ...base, pick, form: { error: 'Picks are closed.', outcomeId: 'o1' } });
			await expect.element(screen.getByRole('alert')).toHaveTextContent('Picks are closed.');
			await expect.element(screen.getByRole('radio', { name: 'Porto' })).toBeChecked();
		});

		it('confirms a saved pick', async () => {
			const screen = await render(BetCard, { ...base, pick, form: { saved: true } });
			await expect.element(screen.getByRole('status')).toHaveTextContent('Pick saved.');
		});

		it.each([
			['reloads the page after a failed save', 'failure', 1],
			['keeps the page after a successful save', 'success', 0]
		] as const)('disables the button while saving and %s', async (_, type, reloads) => {
			const screen = await render(BetCard, base);
			await screen.getByRole('radio', { name: 'Porto' }).click();
			await screen.getByRole('button', { name: 'Save pick' }).click();
			await expect.element(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
			await finishSubmit(type);
			await expect.element(screen.getByRole('button', { name: 'Save pick' })).toBeEnabled();
			expect(invalidateAll).toHaveBeenCalledTimes(reloads);
		});

		it('asks a visitor to log in', async () => {
			const screen = await render(BetCard, { ...base, loggedIn: false, user: null });
			await expect.element(screen.getByText('Log in to save your pick.')).toBeVisible();
			await expect.element(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', base.loginHref);
			await expect.element(screen.getByText('Picks are closed.')).not.toBeInTheDocument();
			await expect.element(screen.getByRole('radio')).not.toBeInTheDocument();
		});

		it('sends an Account with no User profile to /no-user', async () => {
			const screen = await render(BetCard, { ...base, user: null });
			await expect.element(screen.getByText('This account has no User profile yet.')).toBeVisible();
			await expect.element(screen.getByRole('link', { name: 'What now?' })).toHaveAttribute('href', '/no-user');
		});
	});

	describe('a free-text Bet', () => {
		it('offers a text box holding the saved answer', async () => {
			const screen = await render(BetCard, { ...base, bet: textBet, pick: answer });
			await expect.element(screen.getByRole('textbox', { name: 'Your answer' })).toHaveValue('Ronaldo');
			await expect.element(screen.getByText('Saved: Ronaldo')).toBeVisible();
			await expect.element(screen.getByRole('button', { name: 'Change answer' })).toBeVisible();
			await expect.element(screen.getByRole('radio')).not.toBeInTheDocument();
		});

		it('clears the free-text answer after withdrawal', async () => {
			const screen = await render(BetCard, { ...base, bet: textBet, pick: answer });
			await screen.getByRole('textbox', { name: 'Your answer' }).fill('Messi');
			await screen.getByRole('button', { name: 'Withdraw', exact: true }).click();
			await finishSubmit('success', async () => {
				await screen.rerender({ ...base, bet: textBet, pick: undefined, form: { withdrawn: true } });
			});
			await expect.element(screen.getByRole('textbox', { name: 'Your answer' })).toHaveValue('');
			await expect.element(screen.getByRole('status')).toHaveTextContent('Answer withdrawn.');
			await expect.element(screen.getByRole('button', { name: 'Save answer' })).toBeEnabled();
		});

		it('keeps the typed answer and shows the error after a failed save', async () => {
			const screen = await render(BetCard, {
				...base,
				bet: textBet,
				pick: answer,
				form: { error: 'Answers must be at most 500 characters.', answerText: 'Messi' }
			});
			await expect.element(screen.getByRole('alert')).toHaveTextContent('Answers must be at most 500 characters.');
			await expect.element(screen.getByRole('textbox', { name: 'Your answer' })).toHaveValue('Messi');
		});

		it('confirms a saved answer', async () => {
			const screen = await render(BetCard, { ...base, bet: textBet, pick: answer, form: { saved: true } });
			await expect.element(screen.getByRole('status')).toHaveTextContent('Answer saved.');
		});

		it.each([
			['the saved answer', answer, 'Your answer: Ronaldo'],
			['that the User did not answer', undefined, 'You did not answer.']
		] as const)('shows %s once answers are closed, with no option list', async (_, saved, text) => {
			const screen = await render(BetCard, { ...base, poolStatus: 'CLOSED', bet: textBet, pick: saved });
			await expect.element(screen.getByText('Answers are closed.')).toBeVisible();
			await expect.element(screen.getByText(text)).toBeVisible();
			await expect.element(screen.getByRole('textbox')).not.toBeInTheDocument();
			await expect.element(screen.getByRole('listitem')).not.toBeInTheDocument();
		});

		it.each([
			['OPEN', 'Log in to save your answer.'],
			['CLOSED', 'Log in to see your saved answer.']
		] as const)('asks a visitor to log in while the Pool is %s', async (poolStatus, text) => {
			const screen = await render(BetCard, { ...base, poolStatus, bet: textBet, loggedIn: false, user: null });
			await expect.element(screen.getByText(text)).toBeVisible();
		});
	});

	describe('once picks are locked', () => {
		const locked = { ...base, poolStatus: 'LOCKED' as const };

		it('hides the pick form and shows Picks are locked with the saved pick (46.4)', async () => {
			const screen = await render(BetCard, { ...locked, pick });
			await expect.element(screen.getByText('Picks are locked.')).toBeVisible();
			await expect.element(screen.getByText('Your pick: Benfica')).toBeVisible();
			await expect.element(screen.getByRole('radio')).not.toBeInTheDocument();
		});
	});

	describe('once picks are closed', () => {
		const closed = { ...base, poolStatus: 'CLOSED' as const };

		it("shows the User's pick and no form", async () => {
			const screen = await render(BetCard, { ...closed, pick });
			await expect.element(screen.getByText('Picks are closed.')).toBeVisible();
			await expect.element(screen.getByText('Your pick: Benfica')).toBeVisible();
			await expect.element(screen.getByRole('radio')).not.toBeInTheDocument();
		});

		it('says so when the User did not pick', async () => {
			const screen = await render(BetCard, closed);
			await expect.element(screen.getByText('You did not pick an option.')).toBeVisible();
		});

		it('asks a visitor to log in to see their pick', async () => {
			const screen = await render(BetCard, { ...closed, loggedIn: false, user: null });
			await expect.element(screen.getByText('Log in to see your saved pick.')).toBeVisible();
		});

		it('marks the winner of a resolved Bet, even while the Pool is open', async () => {
			const screen = await render(BetCard, {
				...base,
				bet: { ...bet, resolution: { type: 'choice', winning_outcome_id: 'o1' } }
			});
			await expect.element(screen.getByRole('listitem').filter({ hasText: 'Porto' })).toHaveTextContent('Porto Winner');
			await expect.element(screen.getByRole('listitem').filter({ hasText: 'Benfica' })).toHaveTextContent('Benfica');
			await expect.element(screen.getByText('Picks are closed.')).toBeVisible();
		});

		it('shows Awaiting resolution to the Creator for a closed, unresolved Bet (54.1)', async () => {
			const screen = await render(BetCard, { ...closed, isCreator: true });
			await expect.element(screen.getByText('Awaiting resolution', { exact: true })).toBeVisible();
		});

		it('hides Awaiting resolution from a non-Creator (54.1)', async () => {
			const screen = await render(BetCard, { ...closed, isCreator: false });
			await expect.element(screen.getByText('Awaiting resolution')).not.toBeInTheDocument();
		});

		it('hides Awaiting resolution while open or once resolved (54.1)', async () => {
			const screen = await render(BetCard, { ...base, isCreator: true });
			await expect.element(screen.getByText('Awaiting resolution')).not.toBeInTheDocument();
			await screen.rerender({
				...closed,
				isCreator: true,
				bet: { ...bet, resolution: { type: 'choice', winning_outcome_id: 'o1' } }
			});
			await expect.element(screen.getByText('Awaiting resolution')).not.toBeInTheDocument();
		});
	});
});
