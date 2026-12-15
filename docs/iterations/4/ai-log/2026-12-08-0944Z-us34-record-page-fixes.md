# Treat a refused token as logged out and link the remaining names

- **Who:** Alef Keuffer.
- **Tools:** Cursor (Grok 4.7), code-review findings on stack 488.
- **Outcome:** [PR #489](https://github.com/MESW-LES-2627/les-project-group-8/pull/489) treats a refused token as logged out on the Record page and links the remaining Pool-page names.
- **Delegated:** The isOwn fallback and the two name links.
- **How we checked:** The Record loader test and the CorrectPickers and FormerMembers component tests, via the frontend package's Vitest script.
