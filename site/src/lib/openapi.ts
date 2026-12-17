import { Marked } from 'marked';
import { parse } from 'yaml';
import { permalink, type ClaimAt } from './claim.ts';

/**
 * The API reference: the OpenAPI file the claim links, read at the tag, as a site page in the site's look instead of
 * raw YAML on GitHub (ADR 0017). Every `$ref` is resolved here, so the page only lays the result out.
 */
export type ApiReference = {
	title: string;
	version: string;
	description: string;
	servers: { url: string; description?: string }[];
	operations: Operation[];
};

export type Operation = {
	/** The page anchor: the operationId, else the method and path. */
	id: string;
	method: string;
	path: string;
	summary?: string;
	description?: string;
	/** Whether it names a security requirement (a logged-in User). */
	auth: boolean;
	parameters: {
		name: string;
		in: string;
		required: boolean;
		description?: string;
		schema: Schema;
	}[];
	request: { required: boolean; contentType: string; schema: Schema } | null;
	responses: { status: string; description: string; contentType?: string; schema?: Schema }[];
};

/** A schema to show: a type, and the fields, items or variants inside it. */
export type Schema = {
	/** The component name, when it came from a `$ref`. */
	name?: string;
	/** The type, with its format: `string (uuid)`; `one of` for `oneOf`/`anyOf`. */
	type: string;
	description?: string;
	nullable?: true;
	/** The `enum` values. */
	values?: unknown[];
	fields?: { name: string; required: boolean; schema: Schema }[];
	items?: Schema;
	variants?: Schema[];
	/** A schema inside itself: named, not expanded again. */
	recursive?: true;
};

// The OpenAPI document is untyped YAML; this module is where its shape is read.
type Node = any;

const METHODS = ['get', 'put', 'post', 'patch', 'delete', 'head', 'options', 'trace'];

export function apiReference(text: string): ApiReference {
	const doc: Node = parse(text);

	/** The node a local `$ref` points at, with the last path segment as its name. */
	function deref(node: Node): { node: Node; name?: string } {
		let name: string | undefined;
		while (node?.$ref) {
			const pointer: string = node.$ref;
			name = pointer.split('/').pop();
			node = pointer
				.slice(2)
				.split('/')
				.reduce((at: Node, key) => at?.[key.replace(/~1/g, '/').replace(/~0/g, '~')], doc);
		}
		return { node: node ?? {}, name };
	}

	function schema(raw: Node, seen: string[] = []): Schema {
		const { node, name } = deref(raw);
		if (name && seen.includes(name)) return { name, type: node.type ?? 'object', recursive: true };
		const inside = name ? [...seen, name] : seen;
		const variants = node.oneOf ?? node.anyOf;
		const parts: Node[] = node.allOf ? node.allOf.map((p: Node) => deref(p).node) : [node];
		const properties = Object.assign({}, ...parts.map((p) => p.properties ?? {}));
		const required = new Set(parts.flatMap((p) => p.required ?? []));
		const type = variants
			? 'one of'
			: (parts.find((p) => p.type)?.type ?? (node.allOf || node.properties ? 'object' : 'any'));
		const out: Schema = { type: node.format ? `${type} (${node.format})` : type };
		if (name) out.name = name;
		if (node.description) out.description = String(node.description).trim();
		if (node.nullable) out.nullable = true;
		if (node.enum) out.values = node.enum;
		if (Object.keys(properties).length)
			out.fields = Object.entries(properties).map(([field, value]) => ({
				name: field,
				required: required.has(field),
				schema: schema(value, inside)
			}));
		if (node.items) out.items = schema(node.items, inside);
		if (variants) out.variants = variants.map((v: Node) => schema(v, inside));
		return out;
	}

	/** The first media type of a `content` map and its schema. */
	function content(map: Node) {
		const [contentType, media] = Object.entries<Node>(map ?? {})[0] ?? [];
		return contentType ? { contentType, schema: schema(media?.schema ?? {}) } : {};
	}

	const operations: Operation[] = [];
	for (const [path, rawItem] of Object.entries<Node>(doc.paths ?? {})) {
		const item = deref(rawItem).node;
		for (const method of METHODS) {
			const op = item[method];
			if (!op) continue;
			const parameters = [...(item.parameters ?? []), ...(op.parameters ?? [])]
				.map((p: Node) => deref(p).node)
				.map((p: Node) => ({
					name: p.name,
					in: p.in,
					required: !!p.required,
					description: p.description,
					schema: schema(p.schema ?? {})
				}));
			const body = op.requestBody && deref(op.requestBody).node;
			const request = body?.content
				? {
						required: !!body.required,
						...(content(body.content) as Required<ReturnType<typeof content>>)
					}
				: null;
			operations.push({
				id: op.operationId ?? `${method}${path}`.replace(/[^\w]+/g, '-').replace(/-$/, ''),
				method: method.toUpperCase(),
				path,
				summary: op.summary,
				description: op.description?.trim(),
				auth: !!(op.security ?? doc.security)?.some((s: Node) => Object.keys(s).length),
				parameters,
				request,
				responses: Object.entries<Node>(op.responses ?? {}).map(([status, raw]) => {
					const response = deref(raw).node;
					return {
						status,
						description: String(response.description ?? '').trim(),
						...content(response.content)
					};
				})
			});
		}
	}

	return {
		title: doc.info?.title ?? 'API',
		version: String(doc.info?.version ?? ''),
		description: String(doc.info?.description ?? '').trim(),
		servers: doc.servers ?? [],
		operations
	};
}

/** The repo path of every OpenAPI file (`*openapi*.yaml`) the claim links, relative or as a `blob` permalink. */
export function claimApis(claim: string, at: ClaimAt): string[] {
	const blob = new RegExp(
		`^https://github\\.com/${at.repo}/blob/[^/]+/((?:[^?#]*/)?[^/?#]*openapi[^/?#]*\\.ya?ml)(?:[?#]|$)`
	);
	const paths = new Set<string>();
	const marked = new Marked({ gfm: true });
	marked.walkTokens(marked.lexer(claim), (token) => {
		const path = token.type === 'link' && blob.exec(permalink(token.href, at))?.[1];
		if (path) paths.add(decodeURIComponent(path));
	});
	return [...paths];
}

/** The API reference's page, relative to the site root: `api/` and its repo path without the extension. */
export function apiRoute(path: string): string {
	return `api/${path.replace(/\.ya?ml$/, '')}/`;
}
