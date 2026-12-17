---
id: US7
title: Share a pool link
epic: E2
outcome: O3
status: Done
---

# US7: Share a pool link

**As** a creator, **I want** a link to a single pool, **so that** I can send it to the friends I want to predict.

## Acceptance criteria

| AC   | Given | When | Then |
| ---- | ----- | ---- | ---- |
| 7.1 | a pool exists | I copy its link | the link points to that pool, not to the list |
| ~~7.2~~ | a friend opens a pool link | the page loads | they see the pool without signing up. Superseded by 37.2 and 37.6 ([US37](US37.md)). |
| 7.3 | a link contains an unknown pool id | it is opened | the app returns a 404 page |
