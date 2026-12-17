import { describe, expect, it } from 'vitest';
import { environments } from './hero.ts';

describe('environments', () => {
	it('reads production and staging from the claim’s links table', () => {
		const claim = [
			'| What | Link |',
			'| --- | --- |',
			'| Production | [Production app](https://prod.example.dev) |',
			'| Staging | [Staging app](https://staging.example.dev) |',
			'',
			'## Staging/Production server',
			'',
			'See [deploy.yml](../../.github/workflows/deploy.yml).'
		].join('\n');
		expect(environments(claim)).toEqual({
			production: 'https://prod.example.dev',
			staging: 'https://staging.example.dev'
		});
	});

	it('reads an iteration 0 style bullet list', () => {
		const claim =
			'- Production: https://prod.example.dev\n- Staging: https://staging.example.dev\n';
		expect(environments(claim)).toEqual({
			production: 'https://prod.example.dev',
			staging: 'https://staging.example.dev'
		});
	});

	it('gives null for an environment the claim does not link', () => {
		expect(environments('## Staging/Production server\n\nNothing deployed yet.')).toEqual({
			production: null,
			staging: null
		});
	});
});
