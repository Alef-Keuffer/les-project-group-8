# Design Report — PoolWithFriends

This page summarises the design report. Each section has its own file with the
full text.

## [1. Project overview](design/1-project-overview.md)

PoolWithFriends lets groups of friends compete, without money, on who predicts
best the events they follow together. A Pool's Creator sets it up, approves who
joins and resolves its Bets; Members make Picks and compare their Records on the
Leaderboard. No money, fair results and external services (Supabase,
Cloudflare Workers, Render) shape the design.

## [2. Domain discovery and modeling](design/2-domain.md)

- [2.1. EventStorming results](design/2-domain.md#21-eventstorming-results):
  the Iteration 0 board redrawn in the glossary's current terms.
- [2.2. Domain model](design/2-domain.md#22-domain-model): the concepts of the
  product the vision describes, including what is outside the MVP.

## [3. High-level architecture](design/3-architecture.md)

The component diagram: a SvelteKit frontend on Cloudflare Workers, a Flask
backend on Render, and Supabase Auth and PostgreSQL. The browser talks only to
the SvelteKit server, and only Flask reads and writes the application's tables.

## [4. Future change scenarios](design/4-change-scenarios.md)

Three changes we expect, the coupling and cohesion they would strain, and the
design decision for each.

- [4.1. Multiple Rounds and the interaction between Pools and Picks](design/4-change-scenarios.md#41-scenario-1--multiple-rounds-and-the-interaction-between-pools-and-picks-iteration-1)
  (Iteration 1).
- [4.2. Open-ended Bets alongside multiple-choice Bets](design/4-change-scenarios.md#42-scenario-2--supporting-open-ended-bets-alongside-multiple-choice-bets-iteration-2)
  (Iteration 2).
- [4.3. Per-Bet lock and deadline](design/4-change-scenarios.md#43-scenario-3--per-bet-lock-and-deadline-iteration-4)
  (Iteration 4).

## [5. Design patterns](design/5-design-patterns.md)

Ten patterns, each described at the commit it cites and compared with the
Iteration 4 snapshot.

- [5.1. Strategy](design/5-design-patterns.md#51-strategy--validating-a-picks-answer-by-the-bets-answer-type):
  validating a Pick's answer by the Bet's answer type.
- [5.2. State](design/5-design-patterns.md#52-state--what-a-pool-and-a-bet-allow-in-each-phase):
  what a Pool and a Bet allow in each phase.
- [5.3. Dependency Injection](design/5-design-patterns.md#53-dependency-injection--choosing-each-services-collaborators-in-one-place):
  choosing each service's collaborators in one place.
- [5.4. Layered Architecture](design/5-design-patterns.md#54-layered-architecture--separating-business-rules-from-http-and-storage):
  separating business rules from HTTP and storage.
- [5.5. Aggregates](design/5-design-patterns.md#55-aggregates--deciding-which-objects-must-change-together):
  deciding which objects must change together.
- [5.6. Repositories](design/5-design-patterns.md#56-repositories--keeping-the-database-behind-collections-of-aggregates):
  keeping the database behind collections of aggregates.
- [5.7. Value Objects](design/5-design-patterns.md#57-value-objects--describing-answers-results-and-references-without-identity):
  describing answers, results and references without identity.
- [5.8. Entities](design/5-design-patterns.md#58-entities--what-makes-a-user-pool-bet-or-pick-the-same-thing):
  what makes a User, Pool, Bet or Pick the same thing.
- [5.9. Facade](design/5-design-patterns.md#59-facade--one-door-from-the-page-server-to-flask):
  one door from the page server to Flask.
- [5.10. Side-Effect-Free Functions](design/5-design-patterns.md#510-side-effect-free-functions--the-pool-decides-the-repository-writes):
  the Pool decides, the repository writes.

## [6. Code smells and refactorings](design/6-code-smells.md)

Eleven smells, named after the Refactoring.Guru catalog, each with its evidence,
the refactoring that treats it and whether it is implemented. The
[summary table](design/6-code-smells.md#6-code-smells-and-refactorings) gives
the status of each.

- [6.1. Comments](design/6-code-smells.md#61-comments--the-deadline-rule-on-list_all_picks)
- [6.2. Data Class](design/6-code-smells.md#62-data-class--pool-bet-and-leaderboardentry)
- [6.3. Duplicate Code](design/6-code-smells.md#63-duplicate-code--_utc_iso-and-_is_uuid)
- [6.4. Long Method](design/6-code-smells.md#64-long-method--loading-the-pool-page)
- [6.5. Feature Envy](design/6-code-smells.md#65-feature-envy--scoring-knows-how-a-resolution-determines-correctness)
- [6.6. Feature Envy](design/6-code-smells.md#66-feature-envy--the-routes-decide-which-403-means-an-account-has-no-user)
- [6.7. Large Class](design/6-code-smells.md#67-large-class--pool-handles-lifecycle-bets-membership-and-join-requests)
- [6.8. Divergent Change](design/6-code-smells.md#68-divergent-change--pool-and-bet-parse-raw-http-json-payloads-inside-domain-methods)
- [6.9. Data Clumps](design/6-code-smells.md#69-data-clumps--user_id-user_name-in-scores)
- [6.10. Duplicate Code](design/6-code-smells.md#610-duplicate-code--repeated-action-session-and-error-handling-on-the-pool-page)
- [6.11. Speculative Generality](design/6-code-smells.md#611-speculative-generality--bet_deadline-ignores-its-bet)
