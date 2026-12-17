# Verify two code smell hypotheses in Pool loading and scoring

- **Who:** Denis Dunaev.
- **Tools:** Codex (GPT-6), Git, and Refactoring.Guru.
- **Outcome:** Documented Long Method and Feature Envy in the [design report](../../../design/6-code-smells.md#6-code-smells-and-refactorings), with evidence and proposed refactorings for both.
- **What we decided ourselves, and why:** During refactoring, Denis was concerned by how much `load()` does on the Pool page. It handles the preview, starts several requests and deals with an expired session in the same function. He also noticed that two modules determine whether a Pick is correct. A change to how a Resolution represents correctness could make the displayed Pick and the Record disagree if only one module were updated. Denis asked the assistant to check both hypotheses against the actual code and the refactoring catalog before including them in the report.
- **Delegated:** Traced both code paths, checked the proposed smell names, and drafted the evidence, consequences, refactorings and verification steps in the report's existing format.
- **How we checked:** Compared the write-up against the code and existing test cases at `ce99813` and checked the new evidence references. The work consisted of documentation, and no application tests were run.
