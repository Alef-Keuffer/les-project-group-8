import { resolve } from 'node:path';

// Set by the publish workflow; the defaults build a preview of this checkout.
export const root = resolve(process.env.SITE_REPO_ROOT ?? '..');
export const ref = process.env.SITE_REF ?? 'staging';
export const target = process.env.SITE_TARGET ?? ref; // the tag, or on staging the commit
export const repo = process.env.SITE_REPO ?? 'MESW-LES-2627/les-project-group-8';
export const viewsDir = process.env.SITE_VIEWS; // the directory scripts/publish_views.py wrote
