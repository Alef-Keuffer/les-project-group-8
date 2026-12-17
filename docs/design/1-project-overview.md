# 1. Project overview

PoolWithFriends is a web application where groups of friends compete, without
money, on who predicts best the events they follow together, such as football
matches, film awards or reality TV. It replaces the forms, spreadsheets and
hand-made scores an organiser uses today. The
[vision](../iterations/3/i03.d001-vision.md) describes the product, and the
[MVP](../mvp.md) the scope we deliver.

**Users.** A Pool's **Creator** sets it up, approves who joins and, as its
**Decider**, resolves its Bets. **Members** make Picks and compare their
Records on the Leaderboard. The terms follow the [glossary](../../GLOSSARY.md).

**What the system does.** It stores Pools and their Bets, manages Memberships
and Join requests, accepts Picks until the Pool's deadline, records
Resolutions, and calculates Records and Leaderboards.

**What shapes the design.**

- **No money.** There are no stakes, odds or prizes, so there are no payments to
  integrate.
- **Fair results.** Members can't see each other's Picks until the deadline, and
  can't change their own after it.
- **External services.** Supabase provides Accounts (Supabase Auth) and the
  database (PostgreSQL). The frontend runs on Cloudflare Workers and the backend
  on Render ([§3](3-architecture.md#3-high-level-architecture)).
