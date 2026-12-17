import { describe, expect, it } from 'vitest';
import { adr, mvpOutcomes, visionBoard } from './vision.ts';

describe('adr', () => {
	it('takes the number from the file name and the title from the `#` heading', () => {
		const record = adr(
			'docs/adr/0004-pools-contain-bets.md',
			'# Pools contain Bets and share one deadline\n\nFor #29, a Pool...\n'
		);
		expect(record).toEqual({
			n: 4,
			path: 'docs/adr/0004-pools-contain-bets.md',
			title: 'Pools contain Bets and share one deadline',
			status: 'accepted',
			supersededBy: null
		});
	});

	it('reads the status from the frontmatter, and what superseded it', () => {
		const record = adr(
			'docs/adr/0002-no-email-confirmation-for-the-demo.md',
			'---\nstatus: superseded by ADR 0010\n---\n\n> Superseded by [ADR 0010](0010-x.md):\n> sign-up now confirms.\n\n# Sign-up does not confirm the email address\n'
		);
		expect(record.title).toBe('Sign-up does not confirm the email address');
		expect(record.status).toBe('superseded by ADR 0010');
		expect(record.supersededBy).toBe(10);
	});

	it('reads a superseded banner when there is no frontmatter', () => {
		const record = adr(
			'docs/adr/0003-flask-is-the-only-door-to-app-tables.md',
			'# Flask is the only way into the app tables\n\n> Partly superseded by [ADR 0012](0012-flask.md):\n> the rule stands.\n'
		);
		expect(record.status).toBe('partly superseded by ADR 0012');
		expect(record.supersededBy).toBe(12);
	});

	it('is accepted when an update banner changes nothing', () => {
		const record = adr(
			'docs/adr/0007-required-checks.md',
			'# Required checks\n\n> Updated: a fourth filtered workflow ([ADR 0014](0014-x.md)).\n'
		);
		expect(record.status).toBe('accepted');
		expect(record.supersededBy).toBeNull();
	});
});

const at = {
	repo: 'MESW-LES-2627/les-project-group-8',
	target: 'iter-3',
	path: 'docs/iterations/3/i03.d001-vision.md'
};
const VISION = `# PoolWithFriends — Product Vision

## Product Vision Board

### Vision

> [What is the reason for creating the product?][pvb]

- Bring friends closer.

### Product

> [What product is it?][pvb]

- [Pools][glossary] on any event.

---

Adapted from the [Product Vision Board][pvb].

## Non-goals

**Product boundary:** no real money.

## References

- Pichler.

[pvb]: https://www.romanpichler.com/pvb.pdf
[glossary]: ../../../GLOSSARY.md
`;

describe('visionBoard', () => {
	it("lists the board's fields without the template's prompts, and the non-goals", () => {
		const board = visionBoard(VISION, at);
		expect(board.fields.map((f) => f.title)).toEqual(['Vision', 'Product']);
		expect(board.fields[0].html).toContain('Bring friends closer.');
		expect(board.fields[0].html).not.toContain('reason for creating');
		expect(board.fields[1].html).not.toContain('Adapted from');
		expect(board.fields[1].html).not.toContain('<hr');
		expect(board.nonGoals).toContain('no real money.');
		expect(board.nonGoals).not.toContain('Pichler');
	});

	it('resolves reference links against the document, at the tag', () => {
		const { fields } = visionBoard(VISION, at);
		expect(fields[1].html).toContain(
			'href="https://github.com/MESW-LES-2627/les-project-group-8/blob/iter-3/GLOSSARY.md"'
		);
	});

	it('has no fields and no non-goals when the document has neither', () => {
		expect(visionBoard('# Vision\n\nProse only.\n', at)).toEqual({ fields: [], nonGoals: null });
	});
});

describe('mvpOutcomes', () => {
	it("is the MVP Outcomes section's list, not the journey under it", () => {
		const outcomes = mvpOutcomes(
			'# MVP\n\n## MVP Outcomes (What the user can do)\n\nEach outcome has an id.\n\n- **O1. Have an Account.**\n- **O2. Make a Pool.**\n\n### Core User Journey (MVP Path)\n\n1. Sign up.\n',
			{ ...at, path: 'docs/mvp.md' }
		);
		expect(outcomes?.count).toBe(2);
		const html = outcomes?.html;
		expect(html).toContain('Have an Account.');
		expect(html).not.toContain('Each outcome');
		expect(html).not.toContain('Sign up');
	});

	it('is null when the document has no outcomes section', () => {
		expect(mvpOutcomes('# MVP\n\n## Scope\n\n- A.\n', at)).toBeNull();
	});
});
