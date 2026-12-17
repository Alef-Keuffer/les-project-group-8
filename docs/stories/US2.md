---
id: US2
title: Create a two-option pool
epic: E2
outcome: O2
status: Done
---

# US2: Create a two-option pool

**As** a user, **I want** to create a pool with a title, a statement, a deadline and exactly two outcomes, **so that** my friends can predict what will happen.

## Acceptance criteria

| AC   | Given | When | Then |
| ---- | ----- | ---- | ---- |
| 2.1 | I am logged in and have valid pool data | I create a pool | the pool is saved as `OPEN`, with me as creator and decider, no winner, and my two outcomes |
| 2.2 | a deadline with a timezone offset | I create a pool | the deadline is stored and returned in UTC |
| 2.3 | a request that still sends a `creator_id` | I create a pool | I get a 400 error and no pool is created |
| 2.4 | fewer or more than two outcomes, an empty one, or two equal ones | I create a pool | I get a 400 error and no pool is created |
| 2.5 | a deadline that is not in the future | I create a pool | I get a 400 error and no pool is created |
| 2.6 | a deadline that is not a valid ISO-8601 timestamp | I create a pool | I get a 400 error and no pool is created |
| 2.7 | an empty name or statement, or one that is too long (120 / 500) | I create a pool | I get a 400 error and no pool is created |
| 2.8 | a request body that is not JSON | I create a pool | I get a 400 error |
| 2.9 | I am not logged in, or my token is invalid | I create a pool | I get a 401 error and no pool is created |
| 2.10 | Ana and Bruno are both logged in | each creates a pool | each pool has its own creator as creator and decider |
| 2.11 | I am a logged-out visitor | I open the create-pool page | I am sent to log in and brought back to it afterwards |
