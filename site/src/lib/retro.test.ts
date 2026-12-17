import { describe, expect, it } from 'vitest';
import { nextAction, retroChain } from './retro.ts';

const repo = 'MESW-LES-2627/les-project-group-8';
const blob = `https://github.com/${repo}/blob`;

const iter4 = `# Retrospective

## What went well

Previous actions:

| Id | Outcome | Evidence |
| :- | :- | :- |
| [I3-DD1](${blob}/iter-3/docs/iterations/3/i03.d009-retrospective.md#do-differently): Assign every selected issue. | Done | [PR #600](https://github.com/${repo}/pull/600) |
| [I3-DD2](${blob}/iter-3/docs/iterations/3/i03.d009-retrospective.md#do-differently): Keep the rulesets active. | Not done | [board](../../pipeline.md#ruleset) |
| [I3-DD3](${blob}/iter-3/docs/iterations/3/i03.d009-retrospective.md#do-differently): Estimate every task. | _To fill at the review_ | _To fill at the review_ |

## What did not go well → Do differently

| Id | Problem | Evidence | Action | Owner |
| :- | :- | :- | :- | :- |
| <a id="i4-dd1"></a>I4-DD1 | Rulesets were bypassed. | [issue #242](https://github.com/${repo}/issues/242) | Carry forward [I3-DD2](${blob}/iter-3/docs/iterations/3/i03.d009-retrospective.md#do-differently): re-enable the rulesets. | Alef |
| <a id="i4-dd2"></a>I4-DD2 | Reviews were slow. | [PR #1](https://github.com/${repo}/pull/1) | Review within a day. | Ana |

## Puzzles

- None.

**Next action:** I4-DD1 (Owner: Alef).
`;

const iter4Unfilled = `# Retrospective

## What went well

| Id | Outcome | Evidence |
| :- | :- | :- |
| [I3-DD1](${blob}/iter-3/docs/iterations/3/i03.d009-retrospective.md#do-differently): Assign every selected issue. | _To fill at the review_ | _To fill at the review_ |

## What did not go well → Do differently

| Id | Problem | Evidence | Action | Owner |
| :- | :- | :- | :- | :- |
| <a id="i4-dd1"></a>I4-DD1 | <one sentence> | <link> | <one actionable process change, or \`Accept: <reason>\`> | <name> |

**Next action:** I4-DD<k> (Owner: <name>).
`;

const iter5 = `# Retrospective

## What went well

| Id | Outcome | Evidence |
| :- | :- | :- |
| [I4-DD1](${blob}/iter-4/docs/iterations/4/i04.d009-retrospective.md#i4-dd1): Re-enable the rulesets. | Partly | [PR #700](https://github.com/${repo}/pull/700) |
`;

const at = { repo, target: 'abc123' };
const path = (n: number) => `docs/iterations/${n}/i0${n}.d009-retrospective.md`;

describe('retroChain', () => {
	it("links each action to its outcome in the next iteration's What went well", () => {
		const chain = retroChain(
			[
				{ iteration: 4, path: path(4), text: iter4 },
				{ iteration: 5, path: path(5), text: iter5 }
			],
			at
		);
		expect(chain.map((a) => [a.id, a.outcome?.status ?? null])).toEqual([
			['I3-DD1', 'Done'],
			['I3-DD2', 'Not done'],
			['I3-DD3', null],
			['I4-DD1', 'Partly'],
			['I4-DD2', null]
		]);
		const [dd1] = chain;
		expect(dd1.action).toBe('Assign every selected issue.');
		expect(dd1.outcome?.href).toBe(
			`https://github.com/${repo}/blob/abc123/${path(4)}#what-went-well`
		);
		expect(dd1.outcome?.evidence).toContain(`href="https://github.com/${repo}/pull/600"`);
		// Relative evidence links become permalinks at the target.
		expect(chain[1].outcome?.evidence).toContain(
			`href="https://github.com/${repo}/blob/abc123/docs/pipeline.md#ruleset"`
		);
	});

	it('names the old id a carried-forward action links', () => {
		const chain = retroChain([{ iteration: 4, path: path(4), text: iter4 }], at);
		const dd1 = chain.find((a) => a.id === 'I4-DD1')!;
		expect(dd1.carriedFrom).toEqual(['I3-DD2']);
		expect(dd1.problem).toBe('Rulesets were bypassed.');
		expect(dd1.owner).toBe('Alef');
		expect(dd1.source).toBe(`https://github.com/${repo}/blob/abc123/${path(4)}`);
		expect(chain.find((a) => a.id === 'I4-DD2')!.carriedFrom).toEqual([]);
	});

	it('shows the previous actions without an outcome before the retrospective is filled in', () => {
		const chain = retroChain([{ iteration: 4, path: path(4), text: iter4Unfilled }], at);
		expect(chain.map((a) => [a.id, a.outcome])).toEqual([['I3-DD1', null]]);
	});

	it('reads nothing from a retrospective without the tables', () => {
		const old = '# Retrospective\n\n## What went well\n\n- Fine.\n\n## Do differently\n\n- More.\n';
		expect(retroChain([{ iteration: 3, path: path(3), text: old }], at)).toEqual([]);
	});

	it("records the problem's evidence, or null when the retrospective has none", () => {
		const chain = retroChain([{ iteration: 4, path: path(4), text: iter4 }], at);
		expect(chain.find((a) => a.id === 'I4-DD1')!.evidence).toContain(
			`href="https://github.com/${repo}/issues/242"`
		);
		// Iteration 3 wrote its actions as bullets: only iteration 4's rating names them.
		const dd1 = chain.find((a) => a.id === 'I3-DD1')!;
		expect([dd1.problem, dd1.evidence, dd1.owner]).toEqual([null, null, null]);
	});

	it("links each action to the compare that shows its change, none for the latest retrospective's", () => {
		const chain = retroChain(
			[
				{ iteration: 4, path: path(4), text: iter4 },
				{ iteration: 5, path: path(5), text: iter5 }
			],
			at
		);
		const compare = `https://github.com/${repo}/compare`;
		expect(chain.map((a) => [a.id, a.compare])).toEqual([
			['I3-DD1', `${compare}/iter-3...iter-4`],
			['I3-DD2', `${compare}/iter-3...iter-4`],
			['I3-DD3', `${compare}/iter-3...iter-4`],
			['I4-DD1', `${compare}/iter-4...abc123`],
			['I4-DD2', `${compare}/iter-4...abc123`]
		]);
		const latest = retroChain([{ iteration: 4, path: path(4), text: iter4 }], at);
		expect(latest.find((a) => a.id === 'I4-DD1')!.compare).toBeNull();
	});
});

describe('nextAction', () => {
	it("names the latest retrospective's next action", () => {
		expect(nextAction([{ iteration: 4, path: path(4), text: iter4 }], at)).toEqual({
			iteration: 4,
			text: 'I4-DD1 (Owner: Alef).',
			source: `https://github.com/${repo}/blob/abc123/${path(4)}`
		});
	});

	it('falls back to an older retrospective while the latest is still its template', () => {
		const iter3 =
			'# Retrospective\n\n**Next action:** Assign every issue (Owner: [Alef](../../team.md)).\n';
		const next = nextAction(
			[
				{ iteration: 3, path: path(3), text: iter3 },
				{ iteration: 4, path: path(4), text: iter4Unfilled }
			],
			at
		);
		expect(next?.iteration).toBe(3);
		expect(next?.text).toBe(
			`Assign every issue (Owner: <a href="https://github.com/${repo}/blob/abc123/docs/team.md">Alef</a>).`
		);
	});

	it('is null when no retrospective names one', () => {
		expect(nextAction([{ iteration: 4, path: path(4), text: '# Retrospective\n' }], at)).toBeNull();
	});
});
