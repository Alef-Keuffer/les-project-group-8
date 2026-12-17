# 2. Domain discovery and modeling

### 2.1. EventStorming results

![PoolWithFriends EventStorming board](../diagrams/eventstorming.drawio.svg)

The board is a single file,
[`eventstorming.drawio.svg`](../diagrams/eventstorming.drawio.svg): an SVG image
that also holds its draw.io source.

It redraws the
[Iteration 0 board](https://github.com/MESW-LES-2627/les-project-group-8/blob/1b737ad504552c60869e3fe3a4e1461101d5aa08/docs/diagrams/Prediction-Pools-EventStorming-aligned.drawio.png)
from our EventStorming at the start of the project, in the
[glossary](../../GLOSSARY.md)'s current terms: Question → Bet,
Prediction → Pick, Result → Resolution, score → Record, Participant → Member,
Participation → Membership, Organizer → Creator or Decider, and invitation →
Join request ([ADR 0011](../adr/0011-every-join-needs-the-creators-approval.md)).

**Processes and responsibilities.** Each red contour is a subdomain:

- **Accounts:** a User creates an Account in Supabase Auth.
- **Pool setup:** a User creates a Pool, or creates one from a Template whose
  Rounds, Bets and Outcomes it copies. The Creator adds Rounds and can delete
  the Pool.
- **Participation:** a User requests to join a Pool. The Creator approves the
  Join request, and can later remove the Member.
- **Bets:** the Creator adds Bets to a Round, sets each Bet's type and maximum
  points, and defines its Outcomes.
- **Picks:** once a Bet has Outcomes, a Member makes a Pick and can change it.
- **Resolution and scoring:** the Decider resolves each Bet and can correct the
  Resolution. Records, the Leaderboard and the statistics follow from it.

**Business rules.** The lilac policies are rules the system applies by itself:

- Whenever a Join request is approved, add its User as a Member.
- Whenever a Round's deadline is reached, lock its Picks.
- Whenever a Bet is resolved or its Resolution corrected, calculate the Records.
- Whenever Records are calculated, update the Leaderboard and the statistics.

Nobody issues a command before *Round deadline reached*: time triggers it, as
the clock at its top right shows.

**Boundaries.** Supabase Auth is the one external system on the board: it keeps
Accounts and logs people in. No external system supplies
results: the Decider resolves each Bet by hand. Members get no notifications,
so no notification system crosses the boundary either.

**Outside the MVP.** The [vision](../iterations/3/i03.d001-vision.md) leaves
Templates, multiple Rounds and richer statistics for future work. In the MVP a
Pick counts as a win or a loss rather than points, and a Bet is resolved at most
once, so maximum points and correcting a Resolution are outside it too. The
board keeps them because they came out of the workshop.

**From the board to the domain model.** The aggregates became the main classes
of the [domain model](#22-domain-model), and the flows between them its
associations:

- *Round added* comes before *Bet added to Round*, so a Pool owns its Rounds and
  each Round owns its Bets.
- A Template owns predefined Rounds. A new Pool copies them, Bets and Outcomes
  included, and can then change without changing the Template.
- *Configure Bet type and maximum points* became Bet's subclasses per answer
  type and its `maximumPoints`.
- The deadline policy became the Round's `pickDeadline` and `acceptsPicks(at)`.
- Membership became a class of its own, one per User and Pool.
- Correcting a Resolution triggers recalculating the scores, and Records,
  Leaderboards and Statistics are calculated from Picks and Resolutions, as the
  last two policies say.

### 2.2. Domain model

![PoolWithFriends domain model](../diagrams/domain-model.svg)

[PlantUML source](../diagrams/domain-model.puml)

The model describes the product of the [vision](../iterations/3/i03.d001-vision.md)
in the [glossary](../../GLOSSARY.md)'s terms. Like the board, it keeps what is
outside the MVP: Templates, multiple Rounds, numerical and list-selection Bets,
points and Statistics.

**Main concepts.**

- A **User** signs in with an **Account** and can create **Pools**. A Pool
  holds **Rounds**, and each Round holds **Bets** and its own deadline. A new
  Pool can copy a **Template**'s Rounds.
- A **Membership** joins a User to a Pool, one per pair. While `REQUESTED` it is
  a pending Join request; once the Creator approves it, the User is a Member
  ([ADR 0011](../adr/0011-every-join-needs-the-creators-approval.md)).
- A multiple-choice **Bet** has 2–10 ordered **Outcomes**. Each **Pick** on it
  selects exactly one Outcome from that Bet. An open-ended Bet has no Outcomes
  and each Pick contains a written answer. A User can make at most one Pick
  per Bet.
- A **Resolution** is the Decider's final decision for one Bet. For a
  multiple-choice Bet, it names exactly one winning Outcome from that Bet.
  For an open-ended Bet, it classifies each submitted Pick as correct or
  incorrect.
- A **Record** counts a User's wins and losses across one or more Pools. A
  **Leaderboard** ranks Users with Picks in a single Pool after its deadline.
  Unresolved Bets contribute neither wins nor losses.

**Modeling choices.**

- **The decider is a role of its own, separate from the creator.** Only a
  Pool's decider
  [resolves its Bets](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L361-L362).
  Today the decider is always the creator, as in the code, which
  [sets the decider to the creator](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L378).
  A third-party decider is outside the MVP
  ([MVP, iteration 0](https://github.com/MESW-LES-2627/les-project-group-8/blob/475eb3006a3a9c0098075fbc884a7ddf9008c04b/docs/iterations/0/i00.d002-mvp.md#L29)), but the role stays in the
  model as its own association.
- **A Pick belongs to a User and a Bet, not to the Membership.** A Pick stays,
  and still counts, after its User leaves or is removed
  ([ADR 0008](../adr/0008-picks-outlive-membership.md)).
- **The deadline belongs to the Round.** `acceptsPicks(at)` compares a time with
  it, so the deadline policy needs no stored lock;
  [§5.2](5-design-patterns.md#52-state--what-a-pool-and-a-bet-allow-in-each-phase) derives the
  Pool's phase the same way.
- **A Resolution is separate from its Bet**, at most one per Bet, so an
  unresolved Bet simply has none.
- **Bet has four subclasses, one per answer type.** The
  [Iteration 1 vision](../iterations/1/i01.d001-vision.md#accounts-participation-and-bets)
  names four answer types: multiple choice, open-ended, numerical and list
  selection. Each type checks its answers in its own way and has its own data,
  such as Outcomes for multiple-choice and list-selection Bets and a unit for
  numerical ones.
- **Leaderboard and Statistics are separate classes.** They answer different
  questions in the
  [Iteration 1 vision](../iterations/1/i01.d001-vision.md#results-scores-and-statistics).
  A Leaderboard ranks the Users of one Pool by their Records, for the whole
  Pool or for one Round, with their positions and position changes. Statistics
  show how the Pool went: each User's accuracy and performance across Rounds,
  and how often each answer was chosen. The Leaderboard is in the MVP and
  Statistics are not, so the code can have one without the other.

**Model and code.** Checked against the code at
[`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3)
(`staging`, 11 December 2026). In
[Iteration 0's code](https://github.com/MESW-LES-2627/les-project-group-8/blob/1b737ad504552c60869e3fe3a4e1461101d5aa08/backend/pools/models.py#L41-L50),
a Pool was a single question with its own deadline, two Outcomes, a decider and
a winning Outcome. Since [ADR 0004](../adr/0004-pools-contain-bets.md), a Pool
contains Bets, as in the model. The MVP's code has only what the MVP needs: no
Rounds, so
[the deadline is the Pool's](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L160);
only multiple-choice and open-ended Bets; and no Templates, points or
Statistics. The Pick lock and the Reveal of
[ADR 0009](../adr/0009-picks-lock-and-reveal-apart-from-the-deadline.md), which
separate when Picks freeze and when they go public from the deadline, are not
built yet, so the model leaves them out too. Bets have no subclasses: each Bet holds the strategy for its
[answer type](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/answers.py#L30-L34)
([§5.1](5-design-patterns.md#51-strategy--validating-a-picks-answer-by-the-bets-answer-type)).
The Accuracy, which the model puts in Statistics, is calculated from a User's
[Record](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L96-L106)
on the
[Record page](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/components/RecordFigures.svelte#L7-L11).
