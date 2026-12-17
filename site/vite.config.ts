import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: { runes: true },
			// Pages serves the site under /les-project-group-8/<staging or iter-N>/; the publish workflow sets BASE_PATH.
			adapter: adapter({ fallback: undefined }),
			// The publish workflow copies scripts/publish_views.py's files next to the page; the link check covers them.
			prerender: {
				handleHttpError: ({ path, message }) => {
					if (!/\/(badge\.svg|views\.md|traceability\.json)$/.test(path)) throw new Error(message);
				}
			},
			paths: { base: (process.env.BASE_PATH ?? '') as '' | `/${string}` }
		})
	],
	test: { include: ['src/**/*.test.ts'] }
});
