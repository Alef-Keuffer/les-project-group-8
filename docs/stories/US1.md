---
id: US1
title: Create an account
epic: E1
outcome: O1
status: Done
---

# US1: Create an account

**As** a person new to the app, **I want** to sign up with my email, a password and a display name, **so that** I have my own Account and the pools I create are shown as mine.

## Acceptance criteria

| AC   | Given | When | Then |
| ---- | ----- | ---- | ---- |
| ~~1.1~~ | I am on the sign-up page | I sign up with a valid email, a password and the name " Ana " | I am logged in and the header shows "Ana". Superseded by 58.1 ([US58](US58.md)). |
| 1.2 | I just signed up | the database is checked | a User exists with my Account's id and the trimmed name |
| 1.3 | a blank name | I sign up | I see "Name cannot be empty." and no Account or User is created |
| 1.4 | a name longer than 80 characters | I sign up | I see "Name must be at most 80 characters." and no Account or User is created |
| 1.5 | a password under 6 characters | I sign up | I see "Password must be at least 6 characters." and no Account or User is created |
| ~~1.6~~ | an email that already has an Account | I sign up | I see "An account with this email already exists." and nothing is created. Superseded by 58.2 ([US58](US58.md)). |

## Notes

Registration does not require email confirmation.
