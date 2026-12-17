# Refactor the Pool page loader

- **Who:** Denis Dunaev.
- **Tools:** Codex (GPT-6), Git, Vitest 5.1.1 and svelte-check.
- **Outcome:** Implemented [§6.4 Long Method](../../../design/6-code-smells.md#64-long-method--loading-the-pool-page) using Extract Method in the [Pool page loader](../../../../frontend/src/routes/pools/%5Bid%5D/+page.server.ts).
- **Delegated:** Extracted Pick loading, session cleanup used by both `401` paths, and the empty page data used by the preview and failure branches. Added loader tests and updated the design report to record the implementation.
- **How we checked:** svelte-check reported zero errors and warnings. All 170 frontend tests passed, including five loader cases covering previews, the anonymous retry, and Picks error handling.
