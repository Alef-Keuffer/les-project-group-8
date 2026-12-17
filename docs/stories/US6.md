---
id: US6
title: Set a deadline in my local time
epic: E2
outcome: O2
status: Done
---

# US6: Set a deadline in my local time

**As** a user, **I want** to enter the deadline in my own timezone, **so that** I do not have to convert it myself.

## Acceptance criteria

| AC   | Given | When | Then |
| ---- | ----- | ---- | ---- |
| 6.1 | I enter a local deadline with a UTC offset | I save the pool | the deadline is stored in UTC |
| 6.2 | a pool has a deadline | I view it | the deadline is shown in my local time |
| 6.3 | I enter a local deadline in the past | I save the pool | I get a 400 error and no pool is created |
