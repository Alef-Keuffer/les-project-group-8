import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { toLocalInput } from '#lib/format.ts';
import PoolForm from './PoolForm.svelte';
import { finishSubmit } from './form-actions.mock.ts';

vi.mock('$app/forms', () => import('./form-actions.mock.ts'));

const NOW = new Date('2026-03-10T09:30:00Z').getTime();
const HOUR = 60 * 60 * 1000;
const inLocalInput = (offsetMs: number) => toLocalInput(new Date(NOW + offsetMs).toISOString());

describe('PoolForm', () => {
	beforeEach(() => {
		// Only Date: real timers keep `expect.element` polling.
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(NOW);
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('starts empty with the deadline one day from now', async () => {
		const screen = await render(PoolForm);
		await expect.element(screen.getByLabelText('Name')).toHaveValue('');
		await expect.element(screen.getByLabelText('Deadline')).toHaveValue(inLocalInput(24 * HOUR));
		await expect.element(screen.getByLabelText('Pick visibility')).toHaveValue('at_bet_deadline');
		await expect.element(screen.getByLabelText('Reveal time')).not.toBeInTheDocument();
		await expect.element(screen.getByLabelText('Listed')).not.toBeChecked(); // 37.1
		await expect.element(screen.getByRole('alert')).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Create pool' })).toBeEnabled();
	});

	it('offers all four Pick visibilities and shows the reveal time only for a set time (48.1)', async () => {
		const screen = await render(PoolForm);
		const visibility = screen.getByLabelText('Pick visibility');
		const options = Array.from((visibility.element() as HTMLSelectElement).options);
		expect(options.map((option) => [option.value, option.textContent])).toEqual([
			['always', 'Always'],
			['at_bet_deadline', "At the bet's deadline"],
			['at_pool_deadline', "At the pool's deadline"],
			['at_reveal_time', 'At a set reveal time']
		]);
		await expect.element(screen.getByLabelText('Reveal time')).not.toBeInTheDocument();
		await visibility.selectOptions('at_reveal_time');
		await expect.element(screen.getByLabelText('Reveal time')).toBeVisible();
	});

	it('explains why a time before the deadline does not show open picks', async () => {
		const screen = await render(PoolForm);
		const visibility = screen.getByLabelText('Pick visibility');
		const deadline = screen.getByLabelText('Deadline');
		await deadline.fill('2030-01-01T20:00');
		await visibility.selectOptions('at_reveal_time');
		const reveal = screen.getByLabelText('Reveal time');
		await reveal.fill('2030-01-01T19:00');
		await expect.element(reveal).toHaveAccessibleDescription(/Choose Always to show picks while a Bet is open/);
		await expect.element(screen.getByRole('button', { name: 'Create pool' })).toBeEnabled();

		await deadline.fill('2030-01-01T19:00');
		await expect.element(screen.getByRole('status')).not.toBeInTheDocument();

		await deadline.fill('2030-01-01T21:00');
		await expect.element(screen.getByRole('status')).toBeVisible();
		await visibility.selectOptions('always');
		await expect.element(screen.getByRole('status')).not.toBeInTheDocument();
	});

	it('posts the reveal time as UTC ISO when Pick visibility is at a set reveal time (48.1)', async () => {
		const screen = await render(PoolForm);
		await screen.getByLabelText('Pick visibility').selectOptions('at_reveal_time');
		const reveal = screen.getByLabelText('Reveal time');
		await reveal.fill('2030-01-01T12:00');
		const formData = new FormData((reveal.element() as HTMLInputElement).form!);
		expect(formData.get('pick_visibility')).toBe('at_reveal_time');
		expect(formData.get('reveal_at')).toBe(new Date('2030-01-01T12:00').toISOString());

		await screen.getByLabelText('Pick visibility').selectOptions('always');
		await expect.element(screen.getByLabelText('Reveal time')).not.toBeInTheDocument();
		expect(new FormData((screen.getByLabelText('Deadline').element() as HTMLInputElement).form!).has('reveal_at')).toBe(false);
	});

	it.each([
		['+1 hour', HOUR],
		['+1 day', 24 * HOUR],
		['+1 week', 7 * 24 * HOUR]
	])('sets the deadline with the %s preset', async (name, offset) => {
		const screen = await render(PoolForm);
		await screen.getByLabelText('Deadline').fill('2030-01-01T12:00');
		await screen.getByRole('button', { name }).click();
		await expect.element(screen.getByLabelText('Deadline')).toHaveValue(inLocalInput(offset));
	});

	it('disables the button while creating', async () => {
		const screen = await render(PoolForm);
		await screen.getByLabelText('Name').fill('Derby');
		await screen.getByRole('button', { name: 'Create pool' }).click();
		await expect.element(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled();
		await finishSubmit('success');
		await expect.element(screen.getByRole('button', { name: 'Create pool' })).toBeEnabled();
	});

	it('posts the deadline as UTC ISO', async () => {
		const screen = await render(PoolForm);
		const deadline = screen.getByLabelText('Deadline');
		await deadline.fill('2030-01-01T12:00');
		const input = deadline.element() as HTMLInputElement;
		// Building FormData fires the `formdata` event, as a real submit does.
		const posted = new FormData(input.form!).get('deadline');
		expect(posted).toBe(new Date('2030-01-01T12:00').toISOString());
	});

	it('explains the optional pick lock and posts it as UTC ISO', async () => {
		const screen = await render(PoolForm);
		const lock = screen.getByLabelText('Pick lock (optional)');
		await expect.element(lock).toHaveValue('');
		await expect.element(lock).toHaveAccessibleDescription(/members can no longer make or change picks/);
		await lock.fill('2030-01-01T10:00');
		const input = lock.element() as HTMLInputElement;
		expect(new FormData(input.form!).get('lock_at')).toBe(new Date('2030-01-01T10:00').toISOString());
	});

	it('restores a failed submission with its errors', async () => {
		const deadline = '2030-01-01T12:00:00.000Z';
		const screen = await render(PoolForm, {
			form: {
				error: 'Fix the highlighted fields.',
				fields: {
					name: 'Name is required.',
					description: 'Description is too long.',
					deadline: 'Deadline must be in the future.'
				},
				values: { name: 'Derby', description: 'Weekend games', deadline }
			}
		});
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Fix the highlighted fields.');
		await expect.element(screen.getByLabelText('Name')).toHaveValue('Derby');
		await expect.element(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
		await expect.element(screen.getByLabelText('Description (optional)')).toHaveValue('Weekend games');
		// The submitted deadline stays instead of the one-day default.
		await expect.element(screen.getByLabelText('Deadline')).toHaveValue(toLocalInput(deadline));
		for (const message of ['Name is required.', 'Description is too long.', 'Deadline must be in the future.']) {
			await expect.element(screen.getByText(message)).toBeVisible();
		}
	});
});
