import { describe, expect, it } from 'vitest';
import { deploys, requiredChecks, workflow, workflowRuns } from './pipeline.ts';
import type { Run } from './snapshot.ts';

const deploy = workflow(
	'.github/workflows/deploy.yml',
	`name: Deploy frontend
on:
  push:
    branches: [main]
    paths: ["frontend/**"]
  workflow_dispatch:
jobs:
  deploy:
    runs-on: ubuntu-latest
`
);
const backend = workflow(
	'.github/workflows/backend-ci.yml',
	`name: Backend CI
on:
  pull_request:
  push:
    branches: [main, staging]
jobs:
  changes:
    runs-on: ubuntu-latest
  test:
    runs-on: ubuntu-latest
`
);
const render = `services:
  - type: web
    name: les-backend
    branch: main
  - type: web
    name: les-backend-staging
    branch: staging
`;

describe('workflow', () => {
	it('reads a workflow file’s name, triggers, push branches and jobs', () => {
		expect(backend).toEqual({
			file: '.github/workflows/backend-ci.yml',
			name: 'Backend CI',
			triggers: ['pull_request', 'push'],
			branches: ['main', 'staging'],
			jobs: ['changes', 'test']
		});
	});

	it('reads a trigger given as a bare string', () => {
		expect(workflow('a.yml', 'on: push\njobs:\n  x: {}\n').triggers).toEqual(['push']);
	});
});

describe('deploys', () => {
	it('names the deploy workflows and Render services that deploy from a branch', () => {
		expect(deploys('main', [deploy, backend], render)).toEqual({
			workflows: [deploy],
			services: ['les-backend']
		});
		expect(deploys('staging', [deploy, backend], render)).toEqual({
			workflows: [],
			services: ['les-backend-staging']
		});
	});
});

describe('requiredChecks', () => {
	it('lists each required check with the workflows whose job it is, and the approvals', () => {
		const rules = [
			{ type: 'pull_request', parameters: { required_approving_review_count: 1 } },
			{
				type: 'required_status_checks',
				parameters: {
					required_status_checks: [{ context: 'test' }, { context: 'lychee' }]
				}
			}
		];
		expect(requiredChecks(rules, [deploy, backend])).toEqual({
			approvals: 1,
			checks: [
				{ context: 'test', workflows: [backend] },
				{ context: 'lychee', workflows: [] }
			]
		});
	});

	it('matches a check only to a workflow a pull request runs, not one that calls it on push', () => {
		const e2e = workflow('e2e.yml', 'on:\n  pull_request:\njobs:\n  e2e: {}\n');
		const publish = workflow('publish.yml', 'on:\n  push:\njobs:\n  e2e: {}\n');
		const rules = [
			{
				type: 'required_status_checks',
				parameters: { required_status_checks: [{ context: 'e2e' }] }
			}
		];
		expect(requiredChecks(rules, [e2e, publish]).checks).toEqual([
			{ context: 'e2e', workflows: [e2e] }
		]);
	});

	it('gives no checks and no approvals for a branch with no such rules', () => {
		expect(requiredChecks([], [backend])).toEqual({ approvals: 0, checks: [] });
	});
});

describe('workflowRuns', () => {
	const run = (id: number, workflow: string, created: string, conclusion = 'success'): Run => ({
		id,
		workflow,
		branch: 'staging',
		event: 'push',
		status: 'completed',
		conclusion,
		sha: 'abc',
		created,
		url: `https://github.com/r/actions/runs/${id}`
	});

	it('gives each workflow its runs, newest first, by name or by file path', () => {
		const runs = [
			run(1, 'Backend CI', '2026-12-01T00:00:00Z'),
			run(2, 'Backend CI', '2026-12-02T00:00:00Z', 'failure'),
			run(3, '.github/workflows/deploy.yml', '2026-12-03T00:00:00Z')
		];
		const byFile = workflowRuns(runs, [deploy, backend]);
		expect(byFile.get(backend.file)!.map((r) => r.id)).toEqual([2, 1]);
		expect(byFile.get(deploy.file)!.map((r) => r.id)).toEqual([3]);
	});
});
