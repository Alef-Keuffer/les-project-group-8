# Prediction Pools

Friends create Pools containing Bets. Each person can save one Pick per Bet.

## Language

### People

**Account**:
The sign-in identity of a person: the email and password they log in with. An Account is confirmed once its person opens the link emailed at sign-up, and only a confirmed Account can log in. A forgotten password is replaced through a link emailed to the Account's address.
_Avoid_: Login, credentials, auth user

**User**:
The person as the app knows them, with a display name; the one who creates pools and makes picks. Each Account has exactly one User, and each User exactly one Account. Users have no friendships: outside a Pool, any other User is just another User.
_Avoid_: Profile, application profile, player, friend

**Member**:
A User who belongs to a Pool and may make Picks in it. A User becomes a Member when the Creator approves their Join request. The Creator is a Member from the start. A Member can leave, and the Creator can remove a Member; either way, the User's Picks stay unless the Creator deletes them.
_Avoid_: Participant, joiner, player

**Former Member**:
A User with Picks in a Pool who is no longer its Member, because they left or were removed. Their Picks still count, but they can't change them. The Creator can delete a Former Member's Picks at any time. The app tags them "former member" without saying which way they went.
_Avoid_: Ex-member, removed user

**Join request**:
A User's request to become a Member of a Pool. The Pool's Creator approves or rejects it, and the User can cancel it while it is pending. Every Pool takes Members only through Join requests.
_Avoid_: Invite, application

### Pools

**Pool**:
A container created empty, with a name, description, creator, decider, a deadline that is also its Bets' default, an optional Pick lock and a Pick visibility. A Pool is listed or unlisted; a new Pool is unlisted unless its Creator lists it. A Pool that is neither locked nor closed is open.

**Creator**:
The User who created a Pool. The Creator approves or rejects Join requests, removes Members and is the Pool's Decider.
_Avoid_: Organizer, owner, admin, host

**Listed Pool**:
A Pool shown in the list of Pools and in search, which anyone can read.

**Unlisted Pool**:
A Pool left off the list of Pools and out of search. Only its Members can read it; anyone else with its link sees only enough to join.
_Avoid_: Private pool, hidden pool

**Pick lock**:
The moment Picks freeze, set by the Creator at or before the deadline, for the whole Pool or for one Bet. Without one, Picks freeze at the deadline. Until the deadline, the Creator can move the Pick lock later or remove it, which unlocks the Picks.
_Avoid_: Cutoff, freeze

**Pick visibility**:
A Pool's setting for when its readers see everyone's Picks on a Bet, and the Bet's results: always, at the Bet's deadline (the default), at the Pool's deadline, or at a set reveal time. A User always sees their own Pick.
_Avoid_: Blind mode, privacy

**Reveal**:
The moment a Bet's Picks and results become public: the later of the Bet's deadline and the moment its Pool's Pick visibility names. With Pick visibility "always", Picks show from the start and results once the Bet is resolved. The Creator can reveal early, and a revealed Bet never hides again. Until then, the Bet's Resolution counts in no Record or Leaderboard.
_Avoid_: Unblinding, publish

**Locked Pool**:
A Pool past its Pick lock but not yet closed. It takes no Join requests or approvals, and none of its Bets takes Picks.
_Avoid_: Frozen pool

**Closed Pool**:
A Pool past its deadline, and so are all its Bets. The Creator can close a Pool early, which moves its deadline to that moment. A Closed Pool never reopens.
_Avoid_: Finished pool

**Resolved Pool**:
A Closed Pool that has at least one Bet, where every Bet has a Resolution. Nobody resolves a Pool: it becomes resolved through the Resolutions of its Bets. A Closed Pool with no Bets is never resolved.
_Avoid_: Finished pool, settled pool

**Bet**:
A statement inside a Pool with an answer type, and optionally its own Pick lock and deadline, each set no later than its Pool's deadline, and the lock no later than the Bet's deadline. Each of its times is the earlier of its own and its Pool's, so moving the Pool's time earlier also moves the Bet's. A Bet is open until its Pick lock, locked until its deadline, and closed after it; a closed Bet never reopens. A multiple-choice Bet has 2–10 ordered Outcomes, radio/dropdown presentation and an optional winning Outcome; a free-text Bet has no Outcomes and takes a written answer of up to 500 characters.
_Avoid_: Question

**Pick**:
A User's answer to one Bet: one Outcome for a multiple-choice Bet, or a written answer for a free-text Bet. Each User has at most one Pick per Bet, and can withdraw it while the Bet is open.
_Avoid_: Prediction, bet, vote

**Decider**:
The one User of a Pool allowed to resolve its Bets. Today the Decider is always the Pool's creator.
_Avoid_: Judge, admin, owner

**Resolution**:
The Decider's final decision for one Bet, made once the Bet is closed. The Decider selects a winning Outcome for a multiple-choice Bet or classifies every submitted Pick as correct or incorrect for a free-text Bet. A Bet is resolved at most once.
_Avoid_: Resolving a pool, settling, result

### Scores

**Record**:
A User's wins and losses over the resolved Bets they picked on within a set of Pools, usually a single Pool. A correct Pick is a win, and an incorrect Pick is a loss. Bets without a Resolution, or not yet revealed, don't count.
_Avoid_: Score, stats

**Leaderboard**:
The Users with a Pick in a Pool, ordered by their Records in that Pool: most wins first, then fewest losses. Users with equal wins and losses share a rank. A Pool has no Leaderboard until one of its Bets is closed.
_Avoid_: Standings, ranking, results

**Accuracy**:
The share of a Record that is wins: wins divided by wins plus losses, as a whole percentage. A Record with no wins or losses has no Accuracy.
_Avoid_: Win rate, hit rate, score

**Pool win**:
A Resolved Pool, every Bet of it revealed, where a User is first on the Leaderboard, alone or tied. A Record over several Pools counts the User's Pool wins out of the selected Pools that are resolved and have every Bet revealed.
_Avoid_: Victory, title, championship
