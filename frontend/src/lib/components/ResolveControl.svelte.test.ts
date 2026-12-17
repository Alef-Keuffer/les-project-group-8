import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { Bet } from '#lib/types.ts';
import ResolveControl from './ResolveControl.svelte';
import { finishSubmit, invalidateAll, submittedAction } from './form-actions.mock.ts';

// The component reads the route's data and action result from `page`; each test sets them here.
const page = vi.hoisted(() => ({
	data: {} as Record<string, unknown>,
	form: null as Record<string, unknown> | null
}));
vi.mock('$app/state', () => ({ page }));
vi.mock('$app/forms', () => import('./form-actions.mock.ts'));
vi.mock('$app/navigation', () => import('./form-actions.mock.ts'));

const bet: Bet = {
	id: 'b1',
	pool_id: 'p1',
	statement: 'Who wins?',
	answer_type: 'choice',
	presentation: 'radio',
	resolution: null,
	revealed: true,
	options: [
		{ id: 'o1', label: 'Porto' },
		{ id: 'o2', label: 'Benfica' }
	],
	lock_at: null,
	deadline: null,
	effective_lock_at: '',
	effective_deadline: '',
	status: 'CLOSED',
	created_at: ''
};

const decider = { id: 'u1', name: 'Ana', confirm_before_resolution: true };
const textBet: Bet = { ...bet, answer_type: 'text', options: [] };

describe('ResolveControl', () => {
	beforeEach(() => {
		page.data = { user: decider, pool: { status: 'CLOSED', decider } };
		page.form = null;
		invalidateAll.mockClear();
		submittedAction.mockClear();
	});

	it('hides the resolution form once the Bet is resolved', async () => {
		const screen = await render(ResolveControl, {
			bet: { ...bet, resolution: { type: 'choice', winning_outcome_id: 'o2' } }
		});
		await expect.element(screen.getByRole('button', { name: 'Resolve bet' })).not.toBeInTheDocument();
	});

	it('requires the Decider to classify each answer and preserves judgements on failure', async () => {
		page.data.picks = [
			{ id: 'a', bet_id: 'b1', user: decider, answer_text: 'Porto' },
			{ id: 'b', bet_id: 'b1', user: { name: 'Bruno' }, answer_text: 'Benfica' }
		];
		page.form = { action: 'resolve', betId: 'b1', error: 'Classify every answer.', judgements: { a: false } };
		const screen = await render(ResolveControl, { bet: textBet });
		const ana = screen.getByRole('combobox', { name: /Ana.*Porto/ });
		const bruno = screen.getByRole('combobox', { name: /Bruno.*Benfica/ });
		await expect.element(ana).toHaveValue('incorrect');
		await expect.element(bruno).toHaveValue('');
		await expect.element(bruno).toHaveAttribute('required');
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Classify every answer.');
	});

	it('lets the Decider confirm without classifying any answers when nobody answered', async () => {
		const screen = await render(ResolveControl, { bet: textBet });
		await expect.element(screen.getByRole('combobox')).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Confirm resolution' })).toBeEnabled();
	});

	it('hides the text resolution form after resolution', async () => {
		const screen = await render(ResolveControl, { bet: { ...textBet, resolution: { type: 'text' } } });
		await expect.element(screen.getByRole('button', { name: 'Confirm resolution' })).not.toBeInTheDocument();
	});

	it('shows a rejected confirmation after a reload', async () => {
		page.form = { action: 'resolve', betId: 'b1', error: 'This bet is already resolved.' };
		const screen = await render(ResolveControl, { bet: { ...textBet, resolution: { type: 'text' } } });
		await expect.element(screen.getByRole('alert')).toHaveTextContent('This bet is already resolved.');
	});

	it('hides the text resolution form when answers failed to load', async () => {
		page.data.picks = [];
		page.data.pickLoadError = 'Could not load answers.';
		const screen = await render(ResolveControl, { bet: textBet });
		await expect.element(screen.getByRole('button', { name: 'Confirm resolution' })).not.toBeInTheDocument();
	});

	it('lets the Decider pick the winner of a closed Pool', async () => {
		const screen = await render(ResolveControl, { bet });
		const select = screen.getByRole('combobox', { name: 'Winning outcome' });
		await expect.element(select).toHaveValue('');
		await expect.element(screen.getByRole('button', { name: 'Resolve bet' })).toBeEnabled();
		await select.selectOptions('Porto');
		await expect.element(select).toHaveValue('o1');
	});

	it.each([
		['reloads the page after a failed resolve', 'failure', 1],
		['keeps the page after a successful resolve', 'success', 0]
	] as const)('disables the button while resolving and %s', async (_, type, reloads) => {
		const screen = await render(ResolveControl, { bet });
		await screen.getByRole('combobox', { name: 'Winning outcome' }).selectOptions('Porto');
		await screen.getByRole('button', { name: 'Resolve bet' }).click();
		await expect.element(screen.getByText('Porto wins. Resolve?')).toBeInTheDocument();
		expect(submittedAction).not.toHaveBeenCalled();
		await screen.getByRole('button', { name: 'Yes' }).click();
		expect(submittedAction).toHaveBeenCalledExactlyOnceWith('?/resolve');
		await expect.element(screen.getByRole('button', { name: 'Resolving…' })).toBeDisabled();
		await finishSubmit(type);
		await expect.element(screen.getByRole('button', { name: 'Resolve bet' })).toBeEnabled();
		expect(invalidateAll).toHaveBeenCalledTimes(reloads);
	});

	it('asks for confirmation with correct and incorrect counts for a free-text Bet', async () => {
		page.data.picks = [
			{ id: 'p1', bet_id: 'b1', user: { id: 'u1', name: 'Ana' }, answer_text: 'A1' },
			{ id: 'p2', bet_id: 'b1', user: { id: 'u2', name: 'Bruno' }, answer_text: 'A2' },
			{ id: 'p3', bet_id: 'b1', user: { id: 'u3', name: 'Carla' }, answer_text: 'A3' },
			{ id: 'p4', bet_id: 'b1', user: { id: 'u4', name: 'Diogo' }, answer_text: 'A4' },
			{ id: 'p5', bet_id: 'b1', user: { id: 'u5', name: 'Eva' }, answer_text: 'A5' }
		];
		const screen = await render(ResolveControl, { bet: textBet });
		await screen.getByRole('combobox', { name: /Ana/ }).selectOptions('correct');
		await screen.getByRole('combobox', { name: /Bruno/ }).selectOptions('correct');
		await screen.getByRole('combobox', { name: /Carla/ }).selectOptions('correct');
		await screen.getByRole('combobox', { name: /Diogo/ }).selectOptions('incorrect');
		await screen.getByRole('combobox', { name: /Eva/ }).selectOptions('incorrect');

		await screen.getByRole('button', { name: 'Confirm resolution' }).click();
		await expect.element(screen.getByText('3 correct, 2 incorrect. Resolve?')).toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Yes' })).toBeEnabled();
		await expect.element(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
		await expect.element(screen.getByRole('button', { name: "Don't ask again" })).toBeEnabled();
		expect(submittedAction).not.toHaveBeenCalled();
	});

	it('returns to the unchanged control when Cancel is clicked in the confirm step', async () => {
		const screen = await render(ResolveControl, { bet });
		const select = screen.getByRole('combobox', { name: 'Winning outcome' });
		await select.selectOptions('Benfica');
		await screen.getByRole('button', { name: 'Resolve bet' }).click();
		await expect.element(screen.getByText('Benfica wins. Resolve?')).toBeInTheDocument();

		await screen.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(screen.getByText('Benfica wins. Resolve?')).not.toBeInTheDocument();
		await expect.element(select).toHaveValue('o2');
		expect(submittedAction).not.toHaveBeenCalled();
	});

	it('turns off confirmation on "Don\'t ask again" and saves at once on the next Resolve', async () => {
		const screen = await render(ResolveControl, { bet });
		const select = screen.getByRole('combobox', { name: 'Winning outcome' });
		await select.selectOptions('Porto');
		await screen.getByRole('button', { name: 'Resolve bet' }).click();
		await expect.element(screen.getByText('Porto wins. Resolve?')).toBeInTheDocument();

		await screen.getByRole('button', { name: "Don't ask again" }).click();
		expect(submittedAction).toHaveBeenCalledExactlyOnceWith('?/disableResolveConfirm');
		await finishSubmit('success');

		await expect.element(screen.getByText('Porto wins. Resolve?')).not.toBeInTheDocument();
		await expect.element(select).toHaveValue('o1');

		submittedAction.mockClear();
		await screen.getByRole('button', { name: 'Resolve bet' }).click();
		expect(submittedAction).toHaveBeenCalledExactlyOnceWith('?/resolve');
		await expect.element(screen.getByText('Porto wins. Resolve?')).not.toBeInTheDocument();
		await finishSubmit('success');
	});

	it('resolves at once without confirmation when confirm_before_resolution is false', async () => {
		page.data.user = { ...decider, confirm_before_resolution: false };
		const screen = await render(ResolveControl, { bet });
		await screen.getByRole('combobox', { name: 'Winning outcome' }).selectOptions('Porto');
		await screen.getByRole('button', { name: 'Resolve bet' }).click();
		expect(submittedAction).toHaveBeenCalledExactlyOnceWith('?/resolve');
		await expect.element(screen.getByText('Porto wins. Resolve?')).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Resolving…' })).toBeDisabled();
		await finishSubmit('success');
	});

	it('keeps the chosen Outcome and shows the error after a failed resolve', async () => {
		page.form = { action: 'resolve', betId: 'b1', error: 'Try again.', winningOutcomeId: 'o2' };
		const screen = await render(ResolveControl, { bet });
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Try again.');
		await expect.element(screen.getByRole('combobox', { name: 'Winning outcome' })).toHaveValue('o2');
	});

	it("ignores another Bet's resolve result", async () => {
		page.form = { action: 'resolve', betId: 'b2', error: 'Try again.' };
		const screen = await render(ResolveControl, { bet });
		await expect.element(screen.getByRole('alert')).not.toBeInTheDocument();
	});

	it.each([
		['the User is not the Decider', () => (page.data.user = { id: 'u2', name: 'Bruno' }), bet],
		['nobody is logged in', () => (page.data.user = null), bet],
		['the Bet is still open', () => {}, { ...bet, status: 'OPEN' as const }],
		['the Bet is locked', () => {}, { ...bet, status: 'LOCKED' as const }]
	])('shows no form when %s', async (_, setUp, shownBet) => {
		setUp();
		const screen = await render(ResolveControl, { bet: shownBet });
		await expect.element(screen.getByRole('button', { name: 'Resolve bet' })).not.toBeInTheDocument();
	});

	it('offers Resolve on a closed Bet while the Pool is still open (47.4)', async () => {
		page.data.pool = { status: 'OPEN', decider };
		const screen = await render(ResolveControl, { bet });
		await expect.element(screen.getByRole('button', { name: 'Resolve bet' })).toBeVisible();
	});

	it.each([
		{ reason: 'the deadline is in the future', status: 'OPEN', user: decider },
		{ reason: 'the visitor is signed out', status: 'CLOSED', user: null },
		{ reason: 'the signed-in User is not the Decider', status: 'CLOSED', user: { id: 'u2', name: 'Bruno' } }
	])('hides text confirmation when $reason', async ({ status, user }) => {
		page.data = {
			user,
			pool: { status: 'OPEN', decider },
			picks: [{ id: 'a', bet_id: 'b1', user: decider, answer_text: 'Porto' }]
		};
		const screen = await render(ResolveControl, { bet: { ...textBet, status: status as Bet['status'] } });
		await expect.element(screen.getByRole('button', { name: 'Confirm resolution' })).not.toBeInTheDocument();
	});

	it('shows the error when the reload finds the User is no longer the Decider', async () => {
		page.data.user = { id: 'u2', name: 'Bruno' };
		page.form = { action: 'resolve', betId: 'b1', error: 'Only the Decider can resolve.' };
		const screen = await render(ResolveControl, { bet });
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Only the Decider can resolve.');
		await expect.element(screen.getByRole('button', { name: 'Resolve bet' })).not.toBeInTheDocument();
	});
});
