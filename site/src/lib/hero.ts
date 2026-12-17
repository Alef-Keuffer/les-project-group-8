/**
 * The story whose recording walks the core user journey (docs/mvp.md) on camera: sign in, create a Pool with Bets,
 * pick, friends join, the deadline closes picking, resolve, the Leaderboard (frontend/e2e/stories.story.ts).
 */
export const JOURNEY = 'US31';

/** The first URL on the claim line that starts with `name`, a links-table row or a bullet, or null. */
function linked(claim: string, name: string): string | null {
	const line = new RegExp(`^[|\\-*\\s]*${name}\\b[^\\n]*?(https?://[^\\s)|>]+)`, 'im');
	return line.exec(claim)?.[1] ?? null;
}

/** The production and staging URLs the claim links, each null when it links none. */
export function environments(claim: string) {
	return { production: linked(claim, 'Production'), staging: linked(claim, 'Staging') };
}
