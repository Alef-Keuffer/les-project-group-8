import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { Bet, Pick } from '#lib/types.ts';
import BetCard from './BetCard.svelte';
import { finishSubmit, invalidateAll, submittedAction, submittedFormData } from './form-actions.mock.ts';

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
	revealed: false,
	options: [
		{ id: 'o1', label: 'Porto' },
		{ id: 'o2', label: 'Benfica' }
	],
	lock_at: null,
	deadline: null,
	effective_lock_at: '',
	effective_deadline: '',
	status: 'OPEN',
	created_at: ''
};
const user = { id: 'u1', name: 'Ana' };
const pick: Pick = { id: 'k1', bet_id: 'b1', user_id: 'u1', user, outcome_id: 'o2', answer_text: null, created_at: '', former_member: false, results_at_reveal: false };
const textBet: Bet = { ...bet, answer_type: 'text', options: [] };
const answer: Pick = { ...pick, outcome_id: null, answer_text: 'Ronaldo' };
const base = { bet, poolStatus: 'OPEN' as const, loggedIn: true, user, loginHref: '/login?next=/pools/p1' };

describe('BetCard', () => {
	beforeEach(() => {
		invalidateAll.mockClear();
		submittedAction.mockClear();
		submittedFormData.mockClear();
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
			await expect.element(screen.getByRole('button', { name: 'Save pick' })).not.toBeInTheDocument();
			await expect.element(screen.getByText('Saved:')).not.toBeInTheDocument();
		});

		it('checks and labels the saved pick', async () => {
			const screen = await render(BetCard, { ...base, pick });
			// The saved option's label carries a "Your pick" tag.
			await expect.element(screen.getByRole('radio', { name: 'Benfica Your pick' })).toBeChecked();
			await expect.element(screen.getByRole('radio', { name: 'Porto', exact: true })).not.toBeChecked();
			await expect.element(screen.getByText('Saved: Benfica')).toBeVisible();
			await expect.element(screen.getByRole('button', { name: 'Change pick' })).not.toBeInTheDocument();
		});

		it('withdraws the saved Pick and lets the Member choose again (56.1)', async () => {
			const screen = await render(BetCard, { ...base, pick });
			await screen.getByRole('button', { name: 'Withdraw', exact: true }).click();
			expect(submittedAction).toHaveBeenLastCalledWith('?/withdrawPick');
			await expect.element(screen.getByRole('button', { name: 'Withdrawing…' })).toBeDisabled();

			await finishSubmit('success', () => screen.rerender({ pick: undefined, form: { withdrawn: true } }));
			await expect.element(screen.getByRole('status')).toHaveTextContent('Pick withdrawn.');
			await expect.element(screen.getByRole('button', { name: 'Withdraw', exact: true })).not.toBeInTheDocument();
			await expect.element(screen.getByRole('radio', { name: 'Porto' })).not.toBeChecked();
			await expect.element(screen.getByRole('radio', { name: 'Benfica' })).not.toBeChecked();
			await screen.getByRole('radio', { name: 'Porto' }).click();
			expect(submittedAction).toHaveBeenLastCalledWith('?/pick');
		});

		it('keeps the saved Pick and hides Withdraw when the API reports a lock (56.2)', async () => {
			const screen = await render(BetCard, { ...base, pick });
			await screen.getByRole('button', { name: 'Withdraw', exact: true }).click();
			await finishSubmit('failure', () => screen.rerender({ form: { error: 'Picks are locked for this pool.' } }));
			expect(invalidateAll).toHaveBeenCalledOnce();
			await screen.rerender({ bet: { ...bet, status: 'LOCKED' } });
			await expect.element(screen.getByRole('alert')).toHaveTextContent('Picks are locked for this pool.');
			await expect.element(screen.getByText('Your pick: Benfica')).toBeVisible();
			await expect.element(screen.getByRole('button', { name: 'Withdraw', exact: true })).not.toBeInTheDocument();
		});

		it.each([
			['a Member without a saved Pick', undefined, true],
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

		it('saves a selected radio option without a save button', async () => {
			const screen = await render(BetCard, base);
			await screen.getByRole('radio', { name: 'Benfica' }).click();
			expect(submittedAction).toHaveBeenCalledExactlyOnceWith('?/pick');
			expect(submittedFormData.mock.calls[0][0].get('outcome_id')).toBe('o2');
			await expect.element(screen.getByRole('status')).toHaveTextContent('Saving pick…');
			await finishSubmit('success', () => screen.rerender({ pick }));
			await expect.element(screen.getByRole('status')).toHaveTextContent('Saved: Benfica');
		});

		it('saves the newest dropdown choice after an earlier request finishes', async () => {
			const screen = await render(BetCard, { ...base, bet: { ...bet, presentation: 'dropdown' } });
			const dropdown = screen.getByRole('combobox', { name: 'Your pick' });
			await dropdown.selectOptions('Porto');
			await dropdown.selectOptions('Benfica');
			expect(submittedFormData.mock.calls.map(([data]) => data.get('outcome_id'))).toEqual(['o1']);
			await finishSubmit('success', () => screen.rerender({ pick: { ...pick, outcome_id: 'o1' } }));
			expect(submittedFormData.mock.calls.map(([data]) => data.get('outcome_id'))).toEqual(['o1', 'o2']);
			await expect.element(dropdown).toHaveValue('o2');
			await finishSubmit('success', () => screen.rerender({ pick }));
			await expect.element(screen.getByRole('status')).toHaveTextContent('Saved: Benfica');
		});

		it('does not refresh or submit a queued pick after leaving the form', async () => {
			const screen = await render(BetCard, base);
			await screen.getByRole('radio', { name: 'Porto' }).click();
			await screen.getByRole('radio', { name: 'Benfica' }).click();
			await screen.unmount();

			const update = vi.fn(async () => {});
			await finishSubmit('success', update);
			expect(update).not.toHaveBeenCalled();
			expect(submittedFormData.mock.calls.map(([data]) => data.get('outcome_id'))).toEqual(['o1']);
		});

		it('offers Retry on failure and keeps the selected option', async () => {
			const screen = await render(BetCard, base);
			await screen.getByRole('radio', { name: 'Benfica' }).click();
			await finishSubmit('failure', undefined, { error: 'Could not save your pick.' });
			expect(invalidateAll).toHaveBeenCalledTimes(1);
			await expect.element(screen.getByRole('alert')).toHaveTextContent('Could not save your pick.');
			await expect.element(screen.getByRole('radio', { name: 'Benfica' })).toBeChecked();
			await screen.getByRole('button', { name: 'Retry pick' }).click();
			expect(submittedFormData.mock.calls.map(([data]) => data.get('outcome_id'))).toEqual(['o2', 'o2']);
			await finishSubmit('success', () => screen.rerender({ pick }));
			await expect.element(screen.getByRole('status')).toHaveTextContent('Saved: Benfica');
		});

		it('asks a visitor to log in', async () => {
			const screen = await render(BetCard, { ...base, loggedIn: false, user: null });
			await expect.element(screen.getByText('Log in to save your pick.')).toBeVisible();
			await expect.element(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', base.loginHref);
			await expect.element(screen.getByText(/^Picks are closed\./)).not.toBeInTheDocument();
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
			await finishSubmit('success', () => screen.rerender({ pick: undefined, form: { withdrawn: true } }));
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
			const screen = await render(BetCard, { ...base, poolStatus: 'CLOSED', bet: { ...textBet, status: 'CLOSED' }, pick: saved });
			await expect.element(screen.getByText(/^Answers are closed\./)).toBeVisible();
			await expect.element(screen.getByText(text)).toBeVisible();
			await expect.element(screen.getByRole('textbox')).not.toBeInTheDocument();
			await expect.element(screen.getByRole('listitem')).not.toBeInTheDocument();
		});

		it.each([
			['OPEN', 'Log in to save your answer.'],
			['CLOSED', 'Log in to see your saved answer.']
		] as const)('asks a visitor to log in while the Bet is %s', async (status, text) => {
			const screen = await render(BetCard, { ...base, bet: { ...textBet, status }, loggedIn: false, user: null });
			await expect.element(screen.getByText(text)).toBeVisible();
		});
	});

	describe("the Bet's own times (US47)", () => {
		const timed: Bet = {
			...bet,
			lock_at: '2030-06-08T18:00:00Z',
			deadline: '2030-06-08T20:00:00Z',
			effective_lock_at: '2030-06-08T18:00:00Z',
			effective_deadline: '2030-06-08T20:00:00Z',
			status: 'LOCKED'
		};

		it('shows its status, Pick lock and deadline (47.1)', async () => {
			const screen = await render(BetCard, { ...base, bet: timed });
			await expect.element(screen.getByText('Locked', { exact: true })).toBeVisible();
			await expect.element(screen.getByText(/^Picks lock/)).toBeVisible();
			await expect.element(screen.getByText(/^Closes/)).toBeVisible();
			await expect.element(screen.getByText(/^Picks lock/).getByRole('time')).toHaveAttribute('datetime', timed.effective_lock_at);
			await expect.element(screen.getByText(/^Closes/).getByRole('time')).toHaveAttribute('datetime', timed.effective_deadline);
		});

		it('shows only the deadline when the Bet has no earlier lock', async () => {
			const screen = await render(BetCard, {
				...base,
				bet: { ...timed, lock_at: null, effective_lock_at: timed.effective_deadline, status: 'OPEN' }
			});
			await expect.element(screen.getByText('Open', { exact: true })).toBeVisible();
			await expect.element(screen.getByText(/^Closes/)).toBeVisible();
			await expect.element(screen.getByText(/^Picks lock/)).not.toBeInTheDocument();
		});

		it('looks as before when the Bet has no times of its own (47.9)', async () => {
			const screen = await render(BetCard, base);
			await expect.element(screen.getByText('Open', { exact: true })).not.toBeInTheDocument();
			await expect.element(screen.getByText(/^Closes/)).not.toBeInTheDocument();
			await expect.element(screen.getByText(/^Picks lock/)).not.toBeInTheDocument();
		});
	});

	describe('once picks are locked', () => {
		const locked = { ...base, bet: { ...bet, status: 'LOCKED' as const } };

		it('hides the pick form and shows Picks are locked with the saved pick (46.4)', async () => {
			const screen = await render(BetCard, { ...locked, pick });
			await expect.element(screen.getByText('Picks are locked.')).toBeVisible();
			await expect.element(screen.getByText('Your pick: Benfica')).toBeVisible();
			await expect.element(screen.getByRole('radio')).not.toBeInTheDocument();
		});

		it("follows the Bet's own lock while the Pool is still open (47.3)", async () => {
			const screen = await render(BetCard, { ...locked, poolStatus: 'OPEN', pick });
			await expect.element(screen.getByText('Picks are locked.')).toBeVisible();
			await expect.element(screen.getByRole('radio')).not.toBeInTheDocument();
		});
	});

	describe('once picks are closed', () => {
		const closedBet = { ...bet, status: 'CLOSED' as const };
		const closed = { ...base, bet: closedBet };

		it("shows the User's pick and no form", async () => {
			const screen = await render(BetCard, { ...closed, pick });
			await expect.element(screen.getByText(/^Picks are closed\./)).toBeVisible();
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

		it('shows only the winning Outcome of a resolved Bet, even while the Pool is open', async () => {
			const screen = await render(BetCard, {
				...base,
				bet: { ...bet, resolution: { type: 'choice', winning_outcome_id: 'o1' } }
			});
			await expect.element(screen.getByRole('status')).toHaveTextContent('Resolved — winning outcome: Porto');
			await expect.element(screen.getByText('Benfica', { exact: true })).not.toBeInTheDocument();
			await expect.element(screen.getByText(/^Picks are closed\./)).not.toBeInTheDocument();
		});

		it('shows Awaiting resolution to the Creator for a closed, unresolved Bet, even in an open Pool (54.1, 47.4)', async () => {
			const screen = await render(BetCard, { ...closed, poolStatus: 'OPEN', isCreator: true });
			await expect.element(screen.getByText('Awaiting resolution', { exact: true })).toBeVisible();
		});

		it('shows a pending result to a non-Creator without the Creator action cue (54.1)', async () => {
			const screen = await render(BetCard, { ...closed, isCreator: false });
			await expect.element(screen.getByText('Picks are closed. Result pending.')).toBeVisible();
			await expect.element(screen.getByText('Awaiting resolution')).not.toBeInTheDocument();
		});

		it('hides Awaiting resolution while open or once resolved (54.1)', async () => {
			const screen = await render(BetCard, { ...base, isCreator: true });
			await expect.element(screen.getByText('Awaiting resolution')).not.toBeInTheDocument();
			await screen.rerender({
				...closed,
				isCreator: true,
				bet: { ...closedBet, resolution: { type: 'choice', winning_outcome_id: 'o1' } }
			});
			await expect.element(screen.getByText('Awaiting resolution')).not.toBeInTheDocument();
		});

		it('tells a Member their resolved Pick waits for the reveal (48.8)', async () => {
			const screen = await render(BetCard, {
				...closed,
				pick: { ...pick, results_at_reveal: true },
				bet: { ...closedBet, revealed: false }
			});
			await expect.element(screen.getByText('Resolved: results at the reveal')).toBeVisible();
			await expect.element(screen.getByText('Your pick: Benfica')).toBeVisible();
		});

		it('does not show the reveal message when the result is already public', async () => {
			const screen = await render(BetCard, { ...closed, pick });
			await expect.element(screen.getByText('Resolved: results at the reveal')).not.toBeInTheDocument();
		});
	});
});
