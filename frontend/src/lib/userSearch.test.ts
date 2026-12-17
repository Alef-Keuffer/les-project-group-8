import { afterEach, describe, expect, it, vi } from 'vitest';
import { distinguishingPrefix, labelUsers, searchUsers } from './userSearch.ts';

const user = (id: string, name: string) => ({ id, name });

describe('labelUsers', () => {
	it('leaves unique names plain', () => {
		expect(labelUsers([user('3f9a1c2d-0000-4000-8000-000000000001', 'Ana')])).toEqual([
			{ user: user('3f9a1c2d-0000-4000-8000-000000000001', 'Ana'), label: 'Ana' }
		]);
	});

	it('adds the shortest id prefix of at least 4 characters to duplicate names', () => {
		const first = user('3f9a1c2d-0000-4000-8000-000000000001', 'alef');
		const second = user('3f9a2c2d-0000-4000-8000-000000000002', 'alef');
		const third = user('9b8c7d6e-0000-4000-8000-000000000003', 'alef');

		expect(labelUsers([first, second, third]).map((entry) => entry.label)).toEqual([
			'alef #3f9a1',
			'alef #3f9a2',
			'alef #9b8c'
		]);
	});

	it('uses 4 characters when the first 4 already tell Users apart', () => {
		const first = user('3f9a1111-0000-4000-8000-000000000001', 'alef');
		const second = user('7b2c9999-0000-4000-8000-000000000002', 'alef');

		expect(distinguishingPrefix(first.id, [second.id])).toBe('3f9a');
		expect(labelUsers([first, second]).map((entry) => entry.label)).toEqual([
			'alef #3f9a',
			'alef #7b2c'
		]);
	});
});

describe('searchUsers', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('calls the /users proxy with the encoded name and returns the Users', async () => {
		const fetchMock = vi.fn(async () => new Response(JSON.stringify([{ id: 'u1', name: 'Ana' }]), { status: 200 }));
		vi.stubGlobal('fetch', fetchMock);

		await expect(searchUsers('Ana Silva')).resolves.toEqual([{ id: 'u1', name: 'Ana' }]);
		expect(fetchMock).toHaveBeenCalledWith('/users?name=Ana+Silva', {
			headers: { accept: 'application/json' }
		});
	});

	it('throws the API error message when the search is refused', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(JSON.stringify({ error: 'Search must be at least 2 characters.' }), { status: 400 }))
		);

		await expect(searchUsers('a')).rejects.toThrow('Search must be at least 2 characters.');
	});

	it('returns an empty list for an unexpected response body', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => new Response('not json', { status: 200 })));

		await expect(searchUsers('an')).resolves.toEqual([]);
	});
});
