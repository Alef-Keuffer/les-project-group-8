---
id: US8
title: Open a single pool
epic: E3
outcome: O3
status: Done
---

# US8: Open a single pool

**As** a user, **I want** to open one pool and read its details, **so that** I can decide how to predict.

## Acceptance criteria

| AC   | Given | When | Then |
| ---- | ----- | ---- | ---- |
| 8.1 | an existing pool | I open it | I see its title, statement, deadline, creator, outcomes and status |
| 8.2 | an existing pool | I open it | its outcomes appear in the order they were created |
| 8.3 | an unknown pool id | I open it | I get a 404 response |
