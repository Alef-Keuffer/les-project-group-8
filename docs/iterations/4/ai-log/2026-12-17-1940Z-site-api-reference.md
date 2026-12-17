# Pages site: OpenAPI as a browsable API reference

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; pnpm; Playwright.
- **Outcome:** [#646](https://github.com/MESW-LES-2627/les-project-group-8/issues/646): every OpenAPI file the claim links gets a site page at `api/<repo path>/`, with each endpoint's method, path, parameters, request and response schemas, and a "source on `ref`" link (`site/src/lib/openapi.ts`, `site/src/routes/api/[...path]/`).
- **Delegated:** The AI wrote the OpenAPI reader test-first (Vitest, including a check over the repo's real OpenAPI files), the page and its nested schema component, and the `docs/pipeline.md` text.
- **What we decided ourselves, and why:** Parse the YAML at build time and lay it out with the site's tokens rather than embed Swagger UI or Redoc, so the page follows the site's theme; `yaml` is the one new dependency.
- **How we checked:** Site test, lint, check and build pass; screenshots looked at in light and dark, desktop and mobile.
- **Notes:** Every schema is shown expanded, so the iteration 3 page is long; the claim's link still points at GitHub until the claim links site pages.
