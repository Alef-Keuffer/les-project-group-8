# Rename the product to Pooling With Friends

- **Who:** João Cerqueira.
- **Tools:** Claude Code (Claude Opus 5.5), started as a side session from another Claude Code session, with the built-in browser for the header check.
- **Outcome:** The app shows "Pooling With Friends" instead of "LES" in every page title, the header logo and the footer, and the [README](../../../../README.md) title matches.
- **Delegated:** Found every user-facing product name with `git grep` on a fresh `origin/staging`, replaced it in the [root layout](../../../../frontend/src/routes/+layout.svelte) and the nine page titles, checked the header at 360, 375, 768 and 1024 px, and refit the logo so the longer name doesn't squeeze the header buttons.
- **What we decided ourselves, and why:** Left alone: the course name LES in the docs, the repo and folder names, the Cloudflare Worker names in `wrangler.jsonc` (renaming them changes the deployed URLs), the `les-theme` storage key (renaming it resets everyone's saved theme), the hero's "prediction pools", which describes what the app does rather than naming it, and the default Svelte favicon, whose `<title>` users never see.
- **Where it was wrong:** The first rename kept the logo's wide `0.16em` letter spacing, made for the three letters of "LES"; at 768 px and on phones the name wrapped and pushed "New pool" and "Sign up" onto two lines. Fixed before committing by dropping that spacing, keeping the name on one line from `sm` up and stopping the button group from shrinking.
- **How we checked:** `pnpm install --frozen-lockfile`, `pnpm check` (0 errors) and `pnpm test` (206 tests passing) in `frontend/`; header measured in the browser at four widths with no horizontal scroll.
