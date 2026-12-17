---
id: US9
title: See a pool's status on its page
epic: E3
outcome: O3
status: Done
---

# US9: See a pool's status on its page

**As** a user, **I want** the pool page to show whether it is open, locked or resolved, **so that** I know whether I can still pick.

## Acceptance criteria

| AC   | Given | When | Then |
| ---- | ----- | ---- | ---- |
| 9.1 | the deadline is in the future and no winner is set | I open the pool | its status is `OPEN` |
| ~~9.2~~ | the deadline has passed and no winner is set | I open the pool | its status is `LOCKED`. Superseded by 45.7 ([US45](US45.md)). |
| 9.3 | a Bet in the pool has a winner | I open the pool | that Bet is shown as `RESOLVED` |
