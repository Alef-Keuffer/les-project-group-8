# Label the existing story steps story-task

- **Who:** Alef Keuffer.
- **Tools:** T3 Code, Claude Code (Claude Opus 5.5), `/implement` skill, `gh` 2.107.0.
- **Outcome:** 128 existing story steps labelled `story-task`, closing [#611](https://github.com/MESW-LES-2627/les-project-group-8/issues/611); loop and count in [its comment](https://github.com/MESW-LES-2627/les-project-group-8/issues/611#issuecomment-7814956161).
- **Delegated:** Claude selected every `Task` whose parent is labelled `user-story` with a GraphQL search, ran the one-off `gh issue edit --add-label` loop, and posted the comment.
- **How we checked:** The search result was compared with a full `repository.issues` listing (same 243 Tasks). Afterwards the issues carrying `story-task` were exactly the 128 selected, each a `Task` under a `user-story`. The Tasks of #31 (#510–#513) and #573 (#574–#593) stayed unlabelled.
