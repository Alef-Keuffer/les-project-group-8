import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { searchForWorkspaceRoot } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: { runes: true },
			// Pages serves the site under /les-project-group-8/<staging or iter-N>/; the publish workflow sets BASE_PATH.
			adapter: adapter({ fallback: undefined }),
			// The publish workflow copies the generators' files (scripts/publish_views.py and others) next to the page; the link
			// check covers them.
			prerender: {
				handleHttpError: ({ path, message }) => {
					if (
						!/\/(badge\.svg|views\.md|traceability\.json|snapshot\.json|increment\.md|backlog\.md)$/.test(
							path
						)
					)
						throw new Error(message);
				}
			},
			paths: { base: (process.env.BASE_PATH ?? '') as '' | `/${string}` }
		})
	],
	// The layout imports the product's tokens from frontend/, which the dev server serves only when allowed.
	server: { fs: { allow: [searchForWorkspaceRoot(process.cwd()), '../frontend/src/tokens.css'] } },
	test: { include: ['src/**/*.test.ts', 'e2e/**/*.test.ts'] }
});
