import { ref } from '#lib/env.ts';

// Every page shows the version switcher, so the layout knows which version this build is.
export function load() {
	return { ref };
}
