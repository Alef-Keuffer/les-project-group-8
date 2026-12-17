# A Bet has its own phase, derived from one shared Schedule

With per-Bet Pick locks and deadlines ([ADR 0009](0009-picks-lock-and-reveal-apart-from-the-deadline.md), US47), a Bet
can be locked or closed while its Pool is still open, so "may this Pick be
made?" is a question about the Bet, not the Pool. We give the Bet its own
phase states (open, locked, closed, and resolved as a kind of closed),
mirroring the Pool's, and move the per-Bet actions there: making and
withdrawing a Pick, resolving, editing a Bet and changing its times. The
Pool's states keep the Pool-wide actions: adding Bets, Join requests and
approvals, and changing the Pool's own times. Both are derived on every call
from one `Schedule` value object (Pick lock and deadline) whose `phase(now)`
holds the only time comparison. A Bet's effective Schedule is its own, clamped
by its Pool's, so a closed Pool always means closed Bets. Bet times are stored
as the Creator set them and clamped when read, never rewritten when the Pool's
times move.

## Considered options

- **Keep one Pool state and test the Bet's times inside each action:** fewest
  classes, but every per-Bet action restates the time rule, which is the
  conditional the State pattern removed.
- **A Pool state composed from its Bets' states:** loses the Pool's own Pick
  lock and deadline, which still govern Join requests and adding Bets.
- **Two derivations, one in `Pool.state` and one for each Bet:** the same
  comparison of lock, deadline and now written twice.
- **Rewrite a Bet's times when the Pool's move earlier:** loses what the
  Creator set and cannot be undone if the Pool's deadline later moves out.

## Consequences

- A Bet can be resolved, and counts as awaiting Resolution, while its Pool is
  still open or locked.
- A new per-Bet action asks `BetState`; a new Pool-wide action asks
  `PoolState`. Neither touches the time rule.
