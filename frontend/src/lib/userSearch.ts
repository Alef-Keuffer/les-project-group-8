import type { UserSummary } from './types.ts';

/** The User search needs at least this many characters, and offers at most this many Users (US41). */
export const MIN_USER_SEARCH = 2;
export const MAX_USER_SUGGESTIONS = 10;

/** A User suggestion with the label to show: the name alone, or with a short id tag when names repeat. */
export interface LabeledUser {
	user: UserSummary;
	label: string;
}

/** The shortest id prefix of at least 4 characters that tells `id` from the other ids. */
export function distinguishingPrefix(id: string, otherIds: string[]): string {
	const target = id.toLowerCase();
	const others = otherIds.map((other) => other.toLowerCase());
	const longest = Math.max(4, target.length);
	for (let length = 4; length <= longest; length += 1) {
		const prefix = target.slice(0, length);
		if (!others.some((other) => other.slice(0, length) === prefix)) return prefix;
	}
	return target;
}

/**
 * Labels the offered Users: names that appear once stay plain, while each User sharing a name
 * gets the shortest distinguishing id prefix, e.g. "alef #3f9a" (US41, grilling Q43).
 */
export function labelUsers(users: UserSummary[]): LabeledUser[] {
	const groups = new Map<string, UserSummary[]>();
	for (const user of users) {
		const key = user.name.toLowerCase();
		const group = groups.get(key);
		if (group) group.push(user);
		else groups.set(key, [user]);
	}
	return users.map((user) => {
		const group = groups.get(user.name.toLowerCase()) ?? [user];
		const label =
			group.length === 1
				? user.name
				: `${user.name} #${distinguishingPrefix(user.id, group.filter((other) => other.id !== user.id).map((other) => other.id))}`;
		return { user, label };
	});
}

/** Calls the SvelteKit `/users` proxy, which forwards the public backend User search (US41). */
export async function searchUsers(name: string): Promise<UserSummary[]> {
	const query = new URLSearchParams({ name });
	const response = await fetch(`/users?${query}`, { headers: { accept: 'application/json' } });
	let data: unknown = null;
	try {
		data = await response.json();
	} catch {
		data = null;
	}
	if (!response.ok) {
		const message =
			data && typeof data === 'object' && 'error' in data
				? String((data as { error: unknown }).error)
				: `User search failed (${response.status}).`;
		throw new Error(message);
	}
	return Array.isArray(data) ? (data as UserSummary[]) : [];
}
