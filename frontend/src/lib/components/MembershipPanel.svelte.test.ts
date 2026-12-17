import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { MembershipStatus, Pool, PoolStatus } from '#lib/types.ts';
import MembershipPanel from './MembershipPanel.svelte';
import { finishSubmit, invalidateAll } from './form-actions.mock.ts';

vi.mock('$app/forms', () => import('./form-actions.mock.ts'));
vi.mock('$app/navigation', () => import('./form-actions.mock.ts'));

const ana = { id: 'u1', name: 'Ana' };
const bruno = { id: 'u2', name: 'Bruno' };
const poolWith = (membership: MembershipStatus, status: PoolStatus = 'OPEN'): Pool => ({
	view: 'full',
	id: 'p1',
	name: 'Derby',
	description: '',
	deadline: '2030-01-01T12:00:00Z',
	lock_at: null,
	pick_visibility: 'at_bet_deadline',
	reveal_at: null,
	status,
	creator: ana,
	decider: ana,
	bets: [],
	created_at: '',
	listed: false,
	membership,
	members: [ana]
});
const loginHref = '/login?redirectTo=%2Fpools%2Fp1';

describe('MembershipPanel', () => {
	beforeEach(() => {
		invalidateAll.mockClear();
	});

	it('offers Request to join to a logged-in non-Member of an open Pool (35.1)', async () => {
		const screen = await render(MembershipPanel, { pool: poolWith('none'), loggedIn: true, user: bruno, loginHref });
		await expect.element(screen.getByRole('button', { name: 'Request to join' })).toBeEnabled();
		await expect.element(screen.getByText('Ana approves or rejects each request.')).toBeVisible();
	});

	it('shows a pending request with Cancel (35.1, 35.4)', async () => {
		const screen = await render(MembershipPanel, { pool: poolWith('requested'), loggedIn: true, user: bruno, loginHref });
		await expect.element(screen.getByRole('status')).toHaveTextContent('Your request to join is pending.');
		await expect.element(screen.getByRole('button', { name: 'Cancel request' })).toBeVisible();
		await expect.element(screen.getByRole('button', { name: 'Request to join' })).not.toBeInTheDocument();
	});

	it('lets a Member leave, keeping their picks (35.7)', async () => {
		const screen = await render(MembershipPanel, { pool: poolWith('member'), loggedIn: true, user: bruno, loginHref });
		await expect.element(screen.getByRole('button', { name: 'Leave pool' })).toBeVisible();
		await expect.element(screen.getByText('If you leave, your picks stay and still count.')).toBeVisible();
	});

	it('shows the Creator nothing, so there is no Leave (35.6)', async () => {
		const screen = await render(MembershipPanel, { pool: poolWith('member'), loggedIn: true, user: ana, loginHref });
		await expect.element(screen.getByRole('region', { name: 'Membership' })).not.toBeInTheDocument();
	});

	it('sends a logged-out visitor to log in and back (35.8)', async () => {
		const screen = await render(MembershipPanel, { pool: poolWith('none'), loggedIn: false, user: null, loginHref });
		await expect.element(screen.getByRole('link', { name: 'Request to join' })).toHaveAttribute('href', loginHref);
		await expect.element(screen.getByText('Log in first, then ask to join.')).toBeVisible();
	});

	it('sends an Account with no User profile to /no-user', async () => {
		const screen = await render(MembershipPanel, { pool: poolWith('none'), loggedIn: true, user: null, loginHref });
		await expect.element(screen.getByText('This account has no User profile yet.')).toBeVisible();
		await expect.element(screen.getByRole('link', { name: 'What now?' })).toHaveAttribute('href', '/no-user');
		await expect.element(screen.getByRole('link', { name: 'Request to join' })).not.toBeInTheDocument();
	});

	it('offers no Request to join when picks are locked (46.6)', async () => {
		const screen = await render(MembershipPanel, {
			pool: poolWith('none', 'LOCKED'),
			loggedIn: true,
			user: bruno,
			loginHref
		});
		await expect.element(screen.getByRole('button', { name: 'Request to join' })).not.toBeInTheDocument();
		await expect.element(screen.getByText('Picks are locked, so this pool takes no new members.')).toBeVisible();
	});

	it('offers no Request to join after the deadline (35.9)', async () => {
		const screen = await render(MembershipPanel, {
			pool: poolWith('none', 'CLOSED'),
			loggedIn: true,
			user: bruno,
			loginHref
		});
		await expect.element(screen.getByRole('button', { name: 'Request to join' })).not.toBeInTheDocument();
		await expect.element(screen.getByText('The deadline has passed, so this pool takes no new members.')).toBeVisible();
	});

	it('keeps Cancel for a request left pending at the deadline (35.9)', async () => {
		const screen = await render(MembershipPanel, {
			pool: poolWith('requested', 'CLOSED'),
			loggedIn: true,
			user: bruno,
			loginHref
		});
		await expect.element(screen.getByRole('button', { name: 'Cancel request' })).toBeVisible();
	});

	it('shows the error of a failed membership action', async () => {
		const form = { action: 'join', error: 'Join requests are closed for this pool.' };
		const screen = await render(MembershipPanel, {
			pool: poolWith('none'),
			loggedIn: true,
			user: bruno,
			loginHref,
			form
		});
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Join requests are closed for this pool.');
	});

	it.each([
		['reloads the page after a failed action', 'failure', 1],
		['keeps the page after a successful action', 'success', 0]
	] as const)('disables the button while submitting and %s', async (_, type, reloads) => {
		const screen = await render(MembershipPanel, { pool: poolWith('none'), loggedIn: true, user: bruno, loginHref });
		await screen.getByRole('button', { name: 'Request to join' }).click();
		await expect.element(screen.getByRole('button', { name: 'Request to join' })).toBeDisabled();
		await finishSubmit(type);
		await expect.element(screen.getByRole('button', { name: 'Request to join' })).toBeEnabled();
		expect(invalidateAll).toHaveBeenCalledTimes(reloads);
	});

	it('re-enables the button if update rejects', async () => {
		const screen = await render(MembershipPanel, { pool: poolWith('none'), loggedIn: true, user: bruno, loginHref });
		await screen.getByRole('button', { name: 'Request to join' }).click();
		await expect.element(screen.getByRole('button', { name: 'Request to join' })).toBeDisabled();
		await expect(finishSubmit('failure', () => Promise.reject(new Error('network')))).rejects.toThrow('network');
		await expect.element(screen.getByRole('button', { name: 'Request to join' })).toBeEnabled();
	});
});
