---
id: US3
title: See the pools
epic: E3
outcome: O3
status: Done
---

# US3: See the pools

**As** a user, **I want** to see all pools with their current status, newest first, **so that** I know which ones are still open.

## Acceptance criteria

| AC   | Given | When | Then |
| ---- | ----- | ---- | ---- |
| 3.1 | no pools exist | I list the pools | I get an empty list |
| 3.2 | two pools created one after the other | I list the pools | the newest one comes first |
| ~~3.3~~ | a pool whose deadline has passed and has no winner | I list the pools | its status is `LOCKED`. Superseded by 45.7 ([US45](US45.md)). |
