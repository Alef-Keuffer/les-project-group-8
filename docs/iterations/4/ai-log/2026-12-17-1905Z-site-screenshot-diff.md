# Site pages in the PR screenshot diff

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; pnpm; Playwright; actionlint.
- **Outcome:** [#637](https://github.com/MESW-LES-2627/les-project-group-8/issues/637): `screenshots.yml` captures every page of the built site, desktop and mobile, light and dark, on the PR's base and head when it changes `site/` (or on a manual run), and shows them in the same before/after comment as the frontend's screens.
- **Delegated:** The AI wrote the route discovery (`site/e2e/routes.ts`) test-first, the Playwright config and showcase spec in `site/`, the two site capture jobs and the path filter in `screenshots.yml`, the pinned views fixture and the docs in `docs/pipeline.md` and `AGENTS.md`.
- **How we checked:** Unit tests, lint, type-check pass; `pnpm screenshots` ran locally twice and gave 24 byte-identical images; `actionlint` reports only the publish step's existing SC2016 note.
- **Notes:** The workflow itself runs only in CI, not exercised here. Its first PR has no base capture (the base has no Playwright in `site/`), so it shows after images only. Animated GIFs are blocked in the capture until #640 gives recordings stills.
