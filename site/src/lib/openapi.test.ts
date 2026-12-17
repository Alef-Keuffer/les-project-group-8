import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { apiReference, apiRoute, claimApis } from './openapi.ts';

const repo = 'MESW-LES-2627/les-project-group-8';

const spec = `
openapi: 3.0.3
info:
  title: Pool API
  description: Pools and Picks.
  version: 0.6.0
servers:
  - url: https://staging.example/api
    description: Staging
paths:
  /pools/{pool_id}:
    parameters:
      - $ref: '#/components/parameters/PoolId'
    get:
      summary: One Pool
      operationId: getPool
      responses:
        '200':
          description: The Pool.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pool'
        '401':
          $ref: '#/components/responses/AuthenticationRequired'
    patch:
      summary: Rename a Pool
      security:
        - bearerAuth: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              allOf:
                - $ref: '#/components/schemas/Named'
                - type: object
                  properties:
                    note: { type: string, nullable: true }
      responses:
        '204':
          description: Renamed.
components:
  parameters:
    PoolId:
      name: pool_id
      in: path
      required: true
      schema: { type: string, format: uuid }
  responses:
    AuthenticationRequired:
      description: No token.
      content:
        application/json:
          schema: { $ref: '#/components/schemas/Error' }
  schemas:
    Error:
      type: object
      required: [error]
      properties:
        error: { type: string }
    Named:
      type: object
      required: [name]
      properties:
        name: { type: string, description: Shown to everyone. }
    Pool:
      type: object
      required: [id]
      properties:
        id: { type: string, format: uuid }
        status: { type: string, enum: [open, closed] }
        parent: { $ref: '#/components/schemas/Pool' }
        bets:
          type: array
          items:
            oneOf:
              - { type: object, properties: { kind: { type: string, enum: [choice] } } }
              - { type: object, properties: { kind: { type: string, enum: [text] } } }
`;

describe('apiReference', () => {
	const api = apiReference(spec);

	it('takes the title, version, description and servers', () => {
		expect([api.title, api.version, api.description]).toEqual([
			'Pool API',
			'0.6.0',
			'Pools and Picks.'
		]);
		expect(api.servers).toEqual([{ url: 'https://staging.example/api', description: 'Staging' }]);
	});

	it('lists each endpoint with its method and path, in file order, with an anchor', () => {
		expect(api.operations.map((o) => [o.method, o.path, o.id, o.auth])).toEqual([
			['GET', '/pools/{pool_id}', 'getPool', false],
			['PATCH', '/pools/{pool_id}', 'patch-pools-pool_id', true]
		]);
	});

	it('resolves path-level and referenced parameters', () => {
		expect(api.operations[0].parameters).toEqual([
			{
				name: 'pool_id',
				in: 'path',
				required: true,
				description: undefined,
				schema: { type: 'string (uuid)' }
			}
		]);
	});

	it('resolves response schemas through $ref, keeping the schema name', () => {
		const [ok, denied] = api.operations[0].responses;
		expect(ok.status).toBe('200');
		expect(ok.description).toBe('The Pool.');
		expect(ok.contentType).toBe('application/json');
		expect(ok.schema?.name).toBe('Pool');
		expect(ok.schema?.fields?.map((f) => [f.name, f.required, f.schema.type])).toEqual([
			['id', true, 'string (uuid)'],
			['status', false, 'string'],
			['parent', false, 'object'],
			['bets', false, 'array']
		]);
		expect(ok.schema?.fields?.[1].schema.values).toEqual(['open', 'closed']);
		// A schema inside itself is named, not expanded again.
		expect(ok.schema?.fields?.[2].schema).toEqual({
			name: 'Pool',
			type: 'object',
			recursive: true
		});
		expect(ok.schema?.fields?.[3].schema.items?.type).toBe('one of');
		expect(ok.schema?.fields?.[3].schema.items?.variants).toHaveLength(2);
		expect(denied).toMatchObject({ status: '401', description: 'No token.' });
		expect(denied.schema?.name).toBe('Error');
	});

	it('merges allOf into one object and shows the request body', () => {
		const request = api.operations[1].request!;
		expect(request.required).toBe(true);
		expect(request.schema.fields?.map((f) => [f.name, f.required, f.schema.nullable])).toEqual([
			['name', true, undefined],
			['note', false, true]
		]);
		expect(api.operations[1].responses[0].schema).toBeUndefined();
		expect(api.operations[0].request).toBeNull();
	});

	it('reads every OpenAPI file in the repo', () => {
		for (const path of [
			'docs/openapi.yaml',
			'docs/iterations/3/i03.d007.openapi.yaml',
			'docs/iterations/2/i02.d007.openapi.yaml'
		]) {
			const real = apiReference(readFileSync(`../${path}`, 'utf8'));
			expect(real.operations.length).toBeGreaterThan(5);
			expect(real.operations.every((o) => o.responses.length)).toBe(true);
		}
	});
});

describe('claimApis', () => {
	it('finds the OpenAPI files the claim links, at any ref, and ignores other files', () => {
		const at = { repo, target: 'iter-3', path: 'docs/iterations/3/CLAIM.md' };
		const claim = `| API contract | [API](https://github.com/${repo}/blob/iter-3/docs/iterations/3/i03.d007.openapi.yaml) |\n\n[living](../../openapi.yaml) [ci](../../../.github/workflows/ci.yml) [doc](x.md)\n`;
		expect(claimApis(claim, at)).toEqual([
			'docs/iterations/3/i03.d007.openapi.yaml',
			'docs/openapi.yaml'
		]);
	});
});

describe('apiRoute', () => {
	it('is `api/` and the repo path without the extension', () => {
		expect(apiRoute('docs/iterations/3/i03.d007.openapi.yaml')).toBe(
			'api/docs/iterations/3/i03.d007.openapi/'
		);
	});
});
