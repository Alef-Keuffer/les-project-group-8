# Trace why US50 introduced an RPC

- **Who:** Alef Keuffer.
- **Tools:** T3 Code, Codex (GPT-6.3 Astra), grill-with-docs (grilling and domain-modeling), Git and GitHub CLI.
- **Outcome:** Traced the RPC on [PR #538](https://github.com/MESW-LES-2627/les-project-group-8/pull/538) to a review fix for concurrent Picks and failed Outcome replacements. [ADR 0012](../../../adr/0012-flask-reaches-postgres-directly.md) already rejected that approach, while the [architecture guide](../../../architecture.md) still recommended the REST client.
- **Delegated:** Codex checked the review comments, original session activity and branch history, including the [RPC addition](https://github.com/MESW-LES-2627/les-project-group-8/commit/9c0fe9d5840c7c2d7b92ddb2682dc8773f0c9342) and [removal](https://github.com/MESW-LES-2627/les-project-group-8/commit/56e680a62631d0d00e5f20a60c95efa885014289).
- **What we decided ourselves, and why:** Keep application logic out of new RPCs and use each repository's injected client during [#31](https://github.com/MESW-LES-2627/les-project-group-8/issues/31). When correctness depends on a transaction, flag the dependency on the repository migration. Updated [agent instructions](../../../../AGENTS.md), the architecture guide and ADRs 0003 and 0012 so feature work and review fixes follow the same rules.
- **How we checked:** Compared the guidance with the wiring in [create_app](../../../../backend/app.py) and the [pools migration](https://github.com/MESW-LES-2627/les-project-group-8/issues/512). Checked local Markdown links and fragments with Lychee.
