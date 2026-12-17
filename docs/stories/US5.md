---
id: US5
title: See who I am
epic: E1
outcome: O1
status: Done
---

# US5: See who I am

**As** a user, **I want** to see which identity the app is using, **so that** I know whose pools and picks I am looking at.

## Acceptance criteria

| AC   | Given | When | Then |
| ---- | ----- | ---- | ---- |
| 5.1 | the app has an active identity | I open any page | my name is shown in the layout |
| 5.2 | the app has an active identity | I reload the page | the same identity is still active |
| 5.3 | no identity can be resolved | I open any page | I am treated as a logged-out visitor |
