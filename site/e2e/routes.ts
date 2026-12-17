import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Every page of a static build but redirects: each prerendered route is a <route>/index.html, so a new route needs no list. */
export function siteRoutes(buildDir: string): string[] {
	return readdirSync(buildDir, { recursive: true, encoding: 'utf8' })
		.map((file) => file.split('\\').join('/'))
		.filter((file) => file === 'index.html' || file.endsWith('/index.html'))
		.filter((file) => !readFileSync(join(buildDir, file), 'utf8').includes('http-equiv="refresh"'))
		.map((file) => '/' + file.slice(0, -'index.html'.length))
		.sort();
}

/** The screenshot's name: `site-` keeps it apart from the frontend's screens in the same PR comment. */
export function screenName(route: string): string {
	return 'site-' + (route.split('/').filter(Boolean).join('-') || 'home');
}
